import type { PrintingTechnology } from "./printing-technology";

export type ProductImportDefinition = {
    id: number;
    name: string;
    category: string;
    skuPattern?: string;
    colorCodes?: Record<string, string>;
    printTechnologies: TechnologyDefinition[];
    surfaces: SurfaceDefinition[];
};

export interface SurfaceDefinition {
    name: string;
    imagePattern?: string;
    colorVariationImageResolution: number;
    colorVariationImageFolder: string;
    printAreas: PrintAreaDefinition[];
}

export interface PrintAreaDefinition {
    name: string;
    code?: string;
    x_mm: number;
    y_mm: number;
    width_mm: number;
    height_mm: number;
}

export type TechnologyDefinition = PrintingTechnology & {
    code?: string;
    name: string;
};
