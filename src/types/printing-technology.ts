export type PrintingTechnology = {
    mode: "nocolor",
    settings: NoColorSettings,
    constraints?: PrintingTechnologyConstraints
} | {
    mode: "limitedcolor",
    settings: LimitedColorSettings,
    constraints?: PrintingTechnologyConstraints
} | {
    mode: "fullcolor",
    settings: FullColorSettings,
    constraints?: PrintingTechnologyConstraints
};

export interface FullColorSettings {
    colorSpace: "rgb" | "cmyk";
}

export interface LimitedColorSettings {
    maxColor: number;
    paletteUid: string;
}

export interface NoColorSettings {
    displayColor: string;
    outputColor: string;
    useDithering: boolean;
}

export interface PrintingTechnologyConstraints {
    allowRaster: boolean;
    targetResolution: number;
    maxArtworkSize?: MaxArtworkSizeConstraint | null;
}

export interface MaxArtworkSizeConstraint {
    width: number;
    height: number;
    shape: "ellipse" | "rectangle";
}
