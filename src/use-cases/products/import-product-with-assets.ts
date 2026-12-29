import { BindingOption, bindingOptions, productOptions, skuAssignments } from "../../services/products/variant-options";
import { inject, injectable } from "tsyringe";
import { BackOfficeApiClient as Api } from "@aurigma/axios-backoffice-api-client";
import { BackOfficeApiClientBuilder } from "../../services/api/backoffice-api-client-builder";
import { designName } from "../../services/products/prepare-product";
import type { PreparedVariant, PreparedProduct } from "../../types/prepared-product";
import { GenerateDesignFromMockupUseCase } from "../designs/generate-design-from-mockup";

export interface ImportOptions {
    folder?: string;
    dryRun?: boolean;
    designsOnly?: boolean;
    editorConfigId?: number;
    pipelineId?: number;
    publish: boolean;
    storefrontId?: number;
}

interface PlannedDesign {
    variant: PreparedVariant;
    asset: string;
    options: BindingOption[];
}

interface DesignConnection {
    designId: string;
    options: BindingOption[];
}

const BATCH_SIZE = 100;

export interface ImportProgress {
    asset: string;
    sku: string;
    surfaces: string[];
    index: number;
    total: number;
    status: "planned" | "created" | "reused";
    designId?: string;
}

export interface ImportResult {
    productId?: number;
    total: number;
    created: number;
    reused: number;
}

type ReportProgress = (event: ImportProgress) => void;

function progressFor(
    { variant, asset }: PlannedDesign, index: number, total: number, status: ImportProgress["status"], designId?: string
): ImportProgress {
    return {
        asset, sku: variant.sku, surfaces: variant.surfaces.map(surface => surface.name),
        index: index + 1, total, status, designId
    };
}

/** Import prepared variants, optionally stopping after the plan or template creation. */
@injectable()
export class ImportProductWithAssetsUseCase {
    constructor(
        @inject(BackOfficeApiClientBuilder) private readonly backOffice: BackOfficeApiClientBuilder,
        @inject(GenerateDesignFromMockupUseCase) private readonly generate: GenerateDesignFromMockupUseCase
    ) {}

    /** Full imports overwrite variant SKUs, including for existing products. A dry run never requests an API client. */
    async execute(input: PreparedProduct, options: ImportOptions, report: ReportProgress): Promise<ImportResult> {
        let productId: number | undefined;
        if (!options.dryRun && !options.designsOnly) {
            const client = await this.backOffice.buildProductsManagementApiClient();
            productId = await this.findOrCreateProduct(client, input, options);
            await this.assignSkus(client, productId, input.variants);
        }

        const plan = await this.planDesigns(input, options.folder, productId);
        if (options.dryRun) {
            plan.forEach((item, index) => report(progressFor(item, index, plan.length, "planned")));
            return { total: plan.length, created: 0, reused: 0 };
        }

        const { created, reused, connections } = await this.importDesigns(plan, report);

        if (productId) {
            await this.bindDesigns(productId, connections);
            if (options.publish && options.storefrontId) {
                await this.publish(input.definition, productId, options.storefrontId);
            }
        }
        return { productId, total: plan.length, created, reused };
    }

    private async findOrCreateProduct(client: Api.ProductsManagementApiClient, input: PreparedProduct, options: ImportOptions) {
        const { definition } = input;
        const { items } = await client.getAllProducts(undefined, undefined, undefined, definition.name);
        const existing = items?.find(p => p.name === definition.name);
        if (options.publish && options.storefrontId) {
            await this.checkReference(options.storefrontId, String(definition.id), existing?.id);
        }
        if (existing?.id) return existing.id;

        return this.createProduct(client, input, options);
    }

    private async createProduct(client: Api.ProductsManagementApiClient, input: PreparedProduct, options: ImportOptions) {
        const { definition, variants } = input;
        const product = await client.createProduct(undefined, {
            name: definition.name,
            tags: [definition.category],
            personalizationWorkflowId: options.editorConfigId,
            processingPipelineId: options.pipelineId,
            options: productOptions(variants)
        });
        if (!product.id) throw new Error("Missing ID for " + definition.name);

        return product.id;
    }

    private async assignSkus(client: Api.ProductsManagementApiClient, productId: number, variants: PreparedVariant[]) {
        const remote = await this.loadVariants(client, productId, variants.length);
        const items = skuAssignments(variants, remote);
        await client.setProductVariantSku(productId, undefined, { items });
    }

    private async loadVariants(client: Api.ProductsManagementApiClient, productId: number, expected: number) {
        const variants: Api.ProductVariantDto[] = [];
        while (variants.length < expected) {
            const page = await client.getProductVariants(productId, undefined, variants.length, BATCH_SIZE);
            if (page.total != null && page.total !== expected) {
                throw new Error("Unexpected variant count for product " + productId + ": " + page.total);
            }
            if (!page.items?.length) throw new Error("Missing variants for product " + productId);
            variants.push(...page.items);
        }

        return variants;
    }

    private async planDesigns(input: PreparedProduct, folder?: string, productId?: number): Promise<PlannedDesign[]> {
        const path = folder ?? "Public storefront/" + input.definition.name;
        let options: Api.ProductOptionDto[] | undefined;
        if (productId) {
            const client = await this.backOffice.buildProductsManagementApiClient();
            options = (await client.getProductOptions(productId)).items ?? [];
        }

        return input.variants.map(variant => ({
            variant,
            asset: path + "/" + designName(variant),
            options: options ? bindingOptions(variant, options) : []
        }));
    }

    private async importDesigns(plan: PlannedDesign[], report: ReportProgress) {
        const connections: DesignConnection[] = [];
        let created = 0;
        for (const [index, item] of plan.entries()) {
            const { variant, asset, options } = item;
            const { designId, reused } = await this.generate.execute(variant, { asset });
            if (!designId) throw new Error("No public design ID for " + asset);
            if (!reused) created++;
            if (options.length) connections.push({ designId, options });

            report(progressFor(item, index, plan.length, reused ? "reused" : "created", designId));
        }

        return { created, reused: plan.length - created, connections };
    }

    private async bindDesigns(productId: number, connections: DesignConnection[]) {
        // Refresh credentials after a long import and keep each request small.
        const client = await this.backOffice.buildProductsManagementApiClient();
        for (let i = 0; i < connections.length; i += BATCH_SIZE) {
            await client.createDesignsConnections(productId, undefined, {
                connections: connections.slice(i, i + BATCH_SIZE)
            });
        }
    }

    private async checkReference(storefrontId: number, reference: string, productId?: number | null) {
        const client = await this.backOffice.buildProductReferencesManagementApiClient();
        const { items } = await client.getAll(storefrontId, reference);
        const existing = items?.find(item => item.productReference === reference);
        if (existing && (!productId || existing.productId !== productId)) {
            throw new Error("External ID " + reference + " already belongs to product " + existing.productId);
        }
        return !!existing;
    }

    private async publish(definition: PreparedProduct["definition"], productId: number, storefrontId: number) {
        const productReference = String(definition.id);
        // Another import may have published this reference since the initial check.
        if (await this.checkReference(storefrontId, productReference, productId)) return;
        const client = await this.backOffice.buildProductReferencesManagementApiClient();
        await client.create(storefrontId, undefined, {
            productId, productReference, productReferenceType: Api.ProductReferenceType.Product,
            productReferenceName: productReference + " (" + definition.name + ") at " + storefrontId
        });
    }
}
