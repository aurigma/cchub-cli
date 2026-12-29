import { randomUUID } from "node:crypto";
import { inject, injectable } from "tsyringe";
import { DesignsApiClient } from "@aurigma/axios-asset-storage-api-client";
import { CreateBlankDesignModel } from "@aurigma/axios-asset-processor-api-client";
import { DesignPreviewMockupStrategy, ProductPreviewFormat, DesignSurfaceDto } from "@aurigma/axios-design-atoms-api-client";
import { AssetStorageApiClientBuilder } from "../../services/api/asset-storage-api-client-builder";
import { AssetProcessorApiClientBuilder } from "../../services/api/asset-processor-api-client-builder";
import { DesignAtomsApiClientBuilder } from "../../services/api/design-atoms-api-client-builder";
import { buildSurfaceModel, configureSurface, points } from "../../services/designs/design-mockup-service";
import { MockupVariant } from "../../types/prepared-product";
import { saveFileResponseToDisk } from "../../utils/save-file-response";

export interface DesignOutput {
    asset?: string;
    preview?: string;
    previewSurface?: string;
}

export interface DesignResult {
    designId?: string;
    reused: boolean;
}

type DesignTarget = { id: string } & (
    | { kind: "existing"; owner?: never }
    | { kind: "new"; owner?: never; remove: () => Promise<unknown> }
    | { kind: "temporary"; owner: string; remove: () => Promise<unknown> }
);

function blankDesign(variant: MockupVariant, name: string, path: string): CreateBlankDesignModel {
    const { area } = variant.surfaces[0];
    return {
        designParams: { name, path, customFields: {} },
        blankDesignSettings: { width: points(area.width_mm), height: points(area.height_mm) }
    };
}

function orderedSurfaces(surfaces: DesignSurfaceDto[], variant: MockupVariant, designId: string) {
    const ordered = [...surfaces].sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
    // Asset Processor supplies the default name for single-surface templates.
    const matches = ordered.length === variant.surfaces.length && ordered.every((surface, index) =>
        ordered.length === 1 || (surface.index === index && surface.name === variant.surfaces[index].name));
    if (!matches) throw new Error("Design " + designId + " has different surfaces. Choose another asset path.");

    return ordered;
}

async function ensureFolder(client: DesignsApiClient, folder: string) {
    let parent = "/";
    for (const name of folder.split("/").filter(Boolean)) {
        const path = parent === "/" ? "/" + name : parent + "/" + name;
        try {
            await client.getFolderContent(path);
        } catch (error) {
            if ((error as { status?: number }).status !== 404) throw error;
            await client.createFolder(undefined, { name, path: parent });
        }
        parent = path;
    }
}

/** Generate or reuse a public template, or preview a temporary private design. */
@injectable()
export class GenerateDesignFromMockupUseCase {
    private readonly preparedFolders = new Set<string>();

    constructor(
        @inject(AssetProcessorApiClientBuilder) private readonly processor: AssetProcessorApiClientBuilder,
        @inject(AssetStorageApiClientBuilder) private readonly storage: AssetStorageApiClientBuilder,
        @inject(DesignAtomsApiClientBuilder) private readonly atoms: DesignAtomsApiClientBuilder
    ) {}

    /** Keep completed public designs even if preview rendering fails. Always remove temporary designs. */
    async execute(variant: MockupVariant, output: DesignOutput): Promise<DesignResult> {
        const index = output.previewSurface
            ? variant.surfaces.findIndex(surface => surface.name === output.previewSurface) : 0;
        if (!variant.surfaces[index]) throw new Error("Unknown preview surface: " + output.previewSurface);

        const target = output.asset
            ? await this.openPublicDesign(variant, output.asset)
            : await this.createTemporaryDesign(variant);

        await this.prepareAndPreview(target, variant, output, index);

        return {
            designId: target.kind === "temporary" ? undefined : target.id,
            reused: target.kind === "existing"
        };
    }

    private async openPublicDesign(variant: MockupVariant, asset: string): Promise<DesignTarget> {
        const parts = asset.split("/");
        const name = parts.pop();
        if (!name) throw new Error("Missing asset name.");
        // Empty path searches all folders, while "/" selects only the root.
        const path = parts.join("/") || "/";
        const storage = await this.storage.buildDesignApiClient();
        if (!this.preparedFolders.has(path)) {
            await ensureFolder(storage, path);
            this.preparedFolders.add(path);
        }
        const { items } = await storage.getAll(undefined, undefined, undefined, undefined,
            undefined, path, false, undefined, undefined, undefined, name);
        const existing = items?.find(item => item.name === name);
        if (existing?.id) return { id: existing.id, kind: "existing" };

        const id = await this.createBlank(variant, name, path);
        if (!id) throw new Error("Missing design ID for " + name);
        return { id, kind: "new", remove: () => storage.delete(id) };
    }

    private async createTemporaryDesign(variant: MockupVariant): Promise<DesignTarget> {
        const owner = "cchub-cli-" + randomUUID();
        const storage = await this.storage.buildPrivateDesignApiClient();
        const id = await this.createBlank(variant, randomUUID(), "", owner);
        if (!id) throw new Error("Missing temporary design ID for " + owner);
        return { id, owner, kind: "temporary", remove: () => storage.delete(id, undefined, owner) };
    }

    private async createBlank(variant: MockupVariant, name: string, path: string, owner?: string) {
        if (variant.surfaces.length > 1) {
            const client = await this.atoms.buildDesignAtomsPrintProductApiClient();
            const surfaces = variant.surfaces.map(buildSurfaceModel);
            return (await client.createDesignProduct(name, path, owner, undefined, { surfaces })).id;
        }
        const body = blankDesign(variant, name, path);
        if (owner) {
            const processor = await this.processor.buildPrivateDesignApiClient();
            return (await processor.createBlankDesign(undefined, owner, body)).id;
        }
        const processor = await this.processor.buildDesignProcessorApiClient();
        return (await processor.createBlankDesign(undefined, body)).id;
    }

    private async prepareDesign(target: DesignTarget, variant: MockupVariant): Promise<void> {
        const client = await this.atoms.buildDesignAtomsPrintProductApiClient();
        const { id: designId, owner } = target;
        const surfaces = await client.getDesignSurfaces(designId, owner);
        const ordered = orderedSurfaces(surfaces, variant, designId);
        if (target.kind === "existing") return;

        for (const [index, side] of variant.surfaces.entries()) {
            const surfaceId = ordered[index].id;
            if (!surfaceId) throw new Error("Missing surface ID for " + side.name);
            await configureSurface({ client, designId, owner, surfaceId }, side, variant.technology);
        }
    }

    private async prepareAndPreview(
        target: DesignTarget, variant: MockupVariant, output: DesignOutput, surfaceIndex: number
    ): Promise<void> {
        let failure: unknown;
        let configured = false;
        try {
            await this.prepareDesign(target, variant);
            configured = true;
            if (output.preview) await this.renderPreview(target, output.preview, surfaceIndex);
        } catch (error) {
            failure = error;
            throw error;
        } finally {
            if (target.kind === "temporary" || (target.kind === "new" && !configured)) {
                await this.cleanup(target, failure);
            }
        }
    }

    private async renderPreview(target: DesignTarget, filename: string, surfaceIndex: number) {
        const renderer = await this.atoms.buildDesignAtomsServiceApiClient();
        const preview = await renderer.renderDesignPreview(null, this.atoms.getCurrentTenantId(), {
            designId: target.id,
            ownerId: target.owner,
            mockupStrategy: DesignPreviewMockupStrategy.UseEmbeddedMockup,
            renderingConfig: {
                fileFormat: ProductPreviewFormat.Png,
                width: 1200,
                height: 1200,
                surfaceIndex,
                visualizePrintAreas: true
            }
        });
        await saveFileResponseToDisk(preview, filename);
    }

    private async cleanup(target: Exclude<DesignTarget, { kind: "existing" }>, failure?: unknown) {
        try {
            await target.remove();
        } catch (error) {
            const cleanupError = new Error((failure ? String(failure) + ". " : "")
                + "Could not remove temporary or incomplete design " + target.id
                + (target.owner ? " for owner " + target.owner : "") + ": " + String(error));
            throw Object.assign(cleanupError, { cause: failure ?? error, cleanupError: error });
        }
    }
}
