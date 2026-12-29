import { DesignAtomsPrintProductApiClient } from "@aurigma/axios-design-atoms-api-client";
import { inject, injectable } from "tsyringe";
import { DesignAtomsApiClientBuilder } from "../../services/api/design-atoms-api-client-builder";
import { DesignSurfacesService } from "../../services/designs/design-surfaces-service";

interface AppendDesignSurfacesInput {
    targetDesignId: string;
    sourceDesignIds: readonly string[];
}

type AppendDesignSurfacesResult =
    | { status: "success"; addedCount: number }
    | { status: "partial"; addedCount: number; totalCount: number; error: unknown };

@injectable()
export class AppendDesignSurfacesUseCase {
    constructor(
        @inject(DesignAtomsApiClientBuilder) private readonly designAtomsApi: DesignAtomsApiClientBuilder,
        @inject(DesignSurfacesService) private readonly designSurfaces: DesignSurfacesService
    ) {}

    public async execute({ targetDesignId, sourceDesignIds }: AppendDesignSurfacesInput): Promise<AppendDesignSurfacesResult> {
        const client = await this.designAtomsApi.buildDesignAtomsPrintProductApiClient();
        const tenantId = this.designAtomsApi.getCurrentTenantId();
        const models = await this.loadSourceModels(client, tenantId, sourceDesignIds);
        const targetSurfaces = await this.designSurfaces.listOrdered(client, targetDesignId, tenantId);
        const lastSurface = targetSurfaces[targetSurfaces.length - 1];
        const nextIndex = (lastSurface?.index ?? -1) + 1;

        return this.appendModels(client, tenantId, targetDesignId, nextIndex, models);
    }

    private async loadSourceModels(
        client: DesignAtomsPrintProductApiClient,
        tenantId: number,
        sourceDesignIds: readonly string[]
    ): Promise<unknown[]> {
        const models: unknown[] = [];

        for (const designId of sourceDesignIds) {
            const surfaces = await this.designSurfaces.listOrdered(client, designId, tenantId);
            for (const { id } of surfaces) {
                models.push(await client.getDesignSurfaceModel(designId, id, null, tenantId));
            }
        }

        return models;
    }

    private async appendModels(
        client: DesignAtomsPrintProductApiClient,
        tenantId: number,
        targetDesignId: string,
        nextIndex: number,
        models: readonly unknown[]
    ): Promise<AppendDesignSurfacesResult> {
        let addedCount = 0;
        try {
            for (const model of models) {
                await client.addDesignSurfaceModel(targetDesignId, nextIndex + addedCount, null, tenantId, model);
                addedCount++;
            }
        } catch (error) {
            if (addedCount === 0) throw error;
            return { status: "partial", addedCount, totalCount: models.length, error };
        }

        return { status: "success", addedCount };
    }
}
