import type { ProductImportDefinition, TechnologyDefinition } from "../../types/product-import-definition";

export type SkuFormatter = (color: string, position: string, technology: TechnologyDefinition) => string;

/** Resolve SKU tokens without changing the labels used to match BackOffice options. */
export function createSkuFormatter({ id, skuPattern, colorCodes }: ProductImportDefinition): SkuFormatter {
    if (skuPattern === undefined) return color => color;

    if (typeof skuPattern !== "string" || !skuPattern.trim()
        || /[{}]/.test(skuPattern.replace(/{(id|color|position|technology)}/g, ""))) {
        throw new Error("Invalid skuPattern. Supported placeholders: {id}, {color}, {position}, {technology}.");
    }

    const colors = new Map(Object.entries(colorCodes ?? {}));

    return (color, position, technology) => {
        const values: Record<string, string> = {
            id: String(id),
            color: colors.get(color) ?? color,
            position,
            technology: technology.code ?? technology.name
        };

        return skuPattern.replace(/{([^{}]+)}/g, (_, key: string) => values[key]);
    };
}
