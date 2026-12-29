import type { PrintAreaDefinition, ProductImportDefinition, TechnologyDefinition } from "./product-import-definition";

export interface MockupSurface {
    name: string;
    image: string;
    dpi: number;
    area: PrintAreaDefinition;
}

export interface MockupVariant {
    color: string;
    position: string;
    surfaces: MockupSurface[];
    technology: TechnologyDefinition;
}

export interface PreparedVariant extends MockupVariant {
    sku: string;
}

export interface PreparedProduct {
    definition: ProductImportDefinition;
    variants: PreparedVariant[];
}
