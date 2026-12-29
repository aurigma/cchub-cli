import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import type { MockupVariant, PreparedProduct, PreparedVariant } from "../../types/prepared-product";
import type { PrintAreaDefinition, SurfaceDefinition, TechnologyDefinition } from "../../types/product-import-definition";
import { collectImages } from "./mockup-images";
import { parseProductDefinition } from "./product-import-validation";
import { createSkuFormatter, type SkuFormatter } from "./sku-formatter";

interface PreparedSurface {
    name: string;
    dpi: number;
    areas: Map<string, PrintAreaDefinition>;
    images: Map<string, string>;
}

interface SurfaceCombinations {
    surfaces: PreparedSurface[];
    colors: string[];
    positions: string[];
}

/** Validate all inputs and resolve each variant before any writes to Hub. */
export async function prepareProduct(file: string): Promise<PreparedProduct> {
    const input: unknown = JSON.parse(await readFile(file, "utf8"));
    const definition = parseProductDefinition(input);
    const formatSku = createSkuFormatter(definition);
    const surfaces = await Promise.all(definition.surfaces.map(surface => prepareSurface(dirname(file), surface)));
    const combinations = matchSurfaces(surfaces);
    const variants = generateVariants(combinations, definition.printTechnologies, formatSku);
    validateDesignNames(variants);

    return { definition, variants };
}

export function designName(variant: MockupVariant): string {
    return [variant.color, variant.position, variant.technology.name].join("-");
}

async function prepareSurface(base: string, surface: SurfaceDefinition): Promise<PreparedSurface> {
    const { name, printAreas, colorVariationImageResolution: dpi, imagePattern } = surface;
    const directory = resolve(base, surface.colorVariationImageFolder);
    const images = await collectImages(directory, name, imagePattern);
    const areas = new Map(printAreas.map(area => [area.name, area]));

    return { name, dpi, areas, images };
}

function checkKeys(expected: string[], actual: string[], label: string) {
    const keys = new Set(actual);
    const required = new Set(expected);
    const missing = expected.filter(key => !keys.has(key));
    const extra = actual.filter(key => !required.has(key));
    if (missing.length || extra.length) {
        throw new Error(label + " must match the first surface. Missing: " + (missing.join(", ") || "none")
            + ". Extra: " + (extra.join(", ") || "none"));
    }
}

function matchSurfaces(surfaces: PreparedSurface[]): SurfaceCombinations {
    const colors = [...surfaces[0].images.keys()];
    const positions = [...surfaces[0].areas.keys()];
    for (const surface of surfaces.slice(1)) {
        checkKeys(colors, [...surface.images.keys()], surface.name + " colors");
        checkKeys(positions, [...surface.areas.keys()], surface.name + " positions");
        for (const position of positions) {
            const code = surface.areas.get(position)?.code ?? position;
            if (code !== (surfaces[0].areas.get(position)?.code ?? position)) {
                throw new Error("Inconsistent SKU code across surfaces for position " + position);
            }
        }
    }
    return { surfaces, colors, positions };
}

function generateVariants(
    { surfaces, colors, positions }: SurfaceCombinations,
    technologies: TechnologyDefinition[],
    formatSku: SkuFormatter
): PreparedVariant[] {
    const variants: PreparedVariant[] = [];
    for (const color of colors) {
        for (const position of positions) {
            // matchSurfaces verified that each surface covers every color and position.
            const sides = surfaces.map(surface => ({
                name: surface.name,
                image: surface.images.get(color)!,
                area: surface.areas.get(position)!,
                dpi: surface.dpi
            }));
            for (const technology of technologies) {
                const sku = formatSku(color, sides[0].area.code ?? position, technology);
                variants.push({ color, position, surfaces: sides, technology, sku });
            }
        }
    }

    return variants;
}

function validateDesignNames(variants: PreparedVariant[]) {
    const names = new Set<string>();
    for (const variant of variants) {
        const name = designName(variant);
        if (names.has(name.toLowerCase())) throw new Error("Duplicate design: " + name);
        names.add(name.toLowerCase());
    }
}
