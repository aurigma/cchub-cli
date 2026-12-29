import { injectable } from "tsyringe";

/** Console output for design previews and batch imports. */
@injectable()
export class ProductImportView {
    example(json: string): void {
        console.log(json);
    }

    design(output: { asset?: string; preview?: string }, result: { designId?: string; reused: boolean }): void {
        if (output.asset) console.log(result.reused ? "Reused" : "Created", output.asset, result.designId);
        if (output.preview) console.log("Preview:", output.preview);
    }

    progress(event: { index: number; total: number; status: string; asset: string; sku: string; surfaces: string[]; designId?: string }): void {
        const sides = event.surfaces.length > 1 ? " [" + event.surfaces.join(", ") + "]" : "";
        const id = event.designId ? " " + event.designId : "";
        console.log(`[${event.index}/${event.total}] ${event.status} ${event.asset} (SKU: ${event.sku})${sides}${id}`);
    }

    summary(result: { productId?: number; total: number; created: number; reused: number }, dryRun?: boolean): void {
        if (result.productId) console.log("Product ID:", result.productId);
        if (dryRun) console.log("Planned designs:", result.total);
        else console.log(`Designs: ${result.total}, created: ${result.created}, reused: ${result.reused}`);
    }
}
