import type {
    PrintAreaDefinition, ProductImportDefinition, SurfaceDefinition, TechnologyDefinition
} from "../../types/product-import-definition";

function isObject(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isText(value: unknown): value is string {
    return typeof value === "string" && value.trim().length > 0;
}

export function isName(value: unknown): value is string {
    return isText(value) && value === value.trim() && value !== "." && value !== ".." && !/[\\/]/.test(value);
}

function positive(value: unknown): value is number {
    return typeof value === "number" && Number.isFinite(value) && value > 0;
}

function offset(value: unknown): value is number {
    return value === 0 || positive(value);
}

function validateCode(code: unknown, field: string): asserts code is string {
    if (!isText(code) || code !== code.trim()) throw new Error("Expected a non-empty SKU code for " + field);
}

function validConstraints(value: unknown): boolean {
    if (value === undefined) return true;
    if (!isObject(value) || typeof value.allowRaster !== "boolean" || !positive(value.targetResolution)) return false;
    const size = value.maxArtworkSize;

    return size == null || (isObject(size) && positive(size.width) && positive(size.height)
        && (size.shape === "rectangle" || size.shape === "ellipse"));
}

function validTechnology(value: unknown): value is TechnologyDefinition {
    if (!isObject(value) || !isName(value.name) || !validConstraints(value.constraints)) return false;
    if (value.code !== undefined) validateCode(value.code, value.name);
    const settings = value.settings;
    if (!isObject(settings)) return false;

    switch (value.mode) {
        case "fullcolor":
            return settings.colorSpace === "rgb" || settings.colorSpace === "cmyk";
        case "limitedcolor":
            return isName(settings.paletteUid) && positive(settings.maxColor) && Number.isInteger(settings.maxColor);
        case "nocolor":
            return isText(settings.displayColor) && isText(settings.outputColor)
                && typeof settings.useDithering === "boolean";
        default:
            return false;
    }
}

function validArea(value: unknown): value is PrintAreaDefinition {
    if (!isObject(value) || !isName(value.name)) return false;
    if (value.code !== undefined) validateCode(value.code, value.name);

    return positive(value.width_mm) && positive(value.height_mm) && offset(value.x_mm) && offset(value.y_mm);
}

function validateSurface(value: unknown, name: string): asserts value is SurfaceDefinition {
    if (!isObject(value) || !isName(value.name) || !positive(value.colorVariationImageResolution)
        || !isText(value.colorVariationImageFolder)) {
        throw new Error("Check name, image folder and resolution for " + name);
    }
    if (value.imagePattern !== undefined && !isName(value.imagePattern)) {
        throw new Error("Invalid imagePattern for " + name);
    }
    const areas = value.printAreas;
    if (!Array.isArray(areas) || !areas.length || !areas.every(validArea)) {
        throw new Error("Expected named printAreas with positive dimensions and non-negative offsets for " + name);
    }
    if (new Set(areas.map(area => area.name)).size !== areas.length) {
        throw new Error("Duplicate position on " + name);
    }
}

function normalizeSurfaces(input: Record<string, unknown>): SurfaceDefinition[] {
    if (!("surfaces" in input)) {
        const surface = { ...input, name: "Front" };
        validateSurface(surface, "Front");

        return [surface];
    }
    if ("printAreas" in input || "imagePattern" in input) {
        throw new Error("Move printAreas and imagePattern into each surface.");
    }
    if (!Array.isArray(input.surfaces) || !input.surfaces.length) {
        throw new Error("Expected a non-empty surfaces array.");
    }

    const names = new Set<string>();
    return input.surfaces.map((entry: unknown) => {
        if (!isObject(entry) || !isName(entry.name) || names.has(entry.name.toLowerCase())) {
            throw new Error("Expected unique surface names.");
        }
        names.add(entry.name.toLowerCase());
        const surface = {
            ...entry,
            colorVariationImageFolder: entry.colorVariationImageFolder ?? input.colorVariationImageFolder,
            colorVariationImageResolution: entry.colorVariationImageResolution ?? input.colorVariationImageResolution
        };
        validateSurface(surface, entry.name);

        return surface;
    });
}

function parsePrintingTechnologies(value: unknown): TechnologyDefinition[] {
    if (!Array.isArray(value) || !value.length || !value.every(validTechnology)) {
        throw new Error("Check printTechnologies names, modes, settings and constraints.");
    }

    return value;
}

function parseColorCodes(value: unknown): Record<string, string> {
    const codes: Record<string, string> = Object.create(null);
    if (value === undefined) return codes;
    if (!isObject(value)) throw new Error("Expected colorCodes to map color names to SKU codes.");

    for (const [name, code] of Object.entries(value)) {
        validateCode(code, name);
        codes[name] = code;
    }

    return codes;
}

/** Resolve inherited photo settings and validate untrusted JSON before reading any images. */
export function parseProductDefinition(input: unknown): ProductImportDefinition {
    if (!isObject(input) || typeof input.id !== "number" || !Number.isSafeInteger(input.id)
        || !isName(input.name) || !isName(input.category)) {
        throw new Error("Check product id, name and category.");
    }
    if (input.skuPattern !== undefined && !isText(input.skuPattern)) throw new Error("Invalid skuPattern.");

    return {
        id: input.id, name: input.name, category: input.category,
        skuPattern: input.skuPattern,
        colorCodes: parseColorCodes(input.colorCodes),
        printTechnologies: parsePrintingTechnologies(input.printTechnologies),
        surfaces: normalizeSurfaces(input)
    };
}
