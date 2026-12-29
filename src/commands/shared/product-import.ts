import { CliUsageError } from "../../cli/errors";
import { checkMockup } from "../../services/products/mockup-images";
import { prepareProduct } from "../../services/products/prepare-product";

export function validateAssetPath(path?: string) {
    if (path && path.split("/").some(part => !part.trim() || part === "." || part === ".." || part.includes("\\"))) {
        throw new CliUsageError("Use a relative Asset Storage path with / between names.");
    }
}

export async function loadProduct(file: string) {
    try {
        return await prepareProduct(file);
    } catch (error) {
        throw new CliUsageError(String(error));
    }
}

export async function validateMockup(file: string) {
    try {
        await checkMockup(file);
    } catch (error) {
        throw new CliUsageError(String(error));
    }
}
