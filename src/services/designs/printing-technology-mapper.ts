import {
    ArtworkShapeType, ColorlessContainerDisplayType, ColorlessContainerDitherType,
    ColorlessContainerFormat, ContainerColorSpace, ContainerConstraintsParams,
    ContainerPrintingMode, DesignSurfaceContainerParams
} from "@aurigma/axios-design-atoms-api-client";
import type { PrintingTechnology, PrintingTechnologyConstraints } from "../../types/printing-technology";

function mapConstraints(constraints?: PrintingTechnologyConstraints): ContainerConstraintsParams | undefined {
    if (!constraints) return undefined;
    const size = constraints.maxArtworkSize;

    return {
        allowRasterObjects: constraints.allowRaster,
        targetResolution: constraints.targetResolution,
        minFontSize: 4,
        maxArtworkSize: size ? {
            width: size.width,
            height: size.height,
            shapeType: size.shape === "ellipse" ? ArtworkShapeType.Ellipse : ArtworkShapeType.Rectangle
        } : null
    };
}

/** Translate a validated printing technology into the settings of the surface's Main container. */
export function containerSettings(technology: PrintingTechnology): DesignSurfaceContainerParams {
    const common = { name: "Main", constraints: mapConstraints(technology.constraints) };

    switch (technology.mode) {
        case "fullcolor": {
            const rgb = technology.settings.colorSpace === "rgb";
            return {
                ...common,
                mode: ContainerPrintingMode.FullColor,
                fullColorSettings: {
                    colorSpace: rgb ? ContainerColorSpace.Rgb : ContainerColorSpace.Cmyk,
                    colorProfile: rgb ? "sRGB IEC61966-2.1" : "U.S. Web Coated (SWOP) v2"
                }
            };
        }
        case "limitedcolor":
            return {
                ...common,
                mode: ContainerPrintingMode.LimitedColor,
                limitedColorSettings: {
                    paletteUID: technology.settings.paletteUid,
                    colors: technology.settings.maxColor
                }
            };
        case "nocolor":
            return {
                ...common,
                mode: ContainerPrintingMode.Colorless,
                colorlessSettings: {
                    displayColor: technology.settings.displayColor,
                    outputColor: technology.settings.outputColor,
                    displayType: ColorlessContainerDisplayType.Color,
                    dither: technology.settings.useDithering
                        ? ColorlessContainerDitherType.Diffusion : ColorlessContainerDitherType.None,
                    ditherAmount: 0.75,
                    format: ColorlessContainerFormat.OneBit
                }
            };
    }
}
