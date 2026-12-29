import { openAsBlob } from "node:fs";
import { basename } from "node:path";
import type { CreateSurfaceModel, DesignAtomsPrintProductApiClient } from "@aurigma/axios-design-atoms-api-client";
import type { MockupSurface } from "../../types/prepared-product";
import type { PrintingTechnology } from "../../types/printing-technology";
import { containerSettings } from "./printing-technology-mapper";

export function points(mm: number): number {
    return mm * 72 / 25.4;
}

/** Hub requires explicit zero margins and an initial position before the mockup is attached. */
export function buildSurfaceModel({ name, area }: MockupSurface): CreateSurfaceModel {
    const margin = { top: 0, left: 0, bottom: 0, right: 0 };
    return {
        name,
        printAreas: [{
            name: area.name,
            position: { left: 0, top: 0 },
            bleed: margin,
            slug: margin,
            size: { width: points(area.width_mm), height: points(area.height_mm) }
        }]
    };
}

interface DesignSurface {
    client: DesignAtomsPrintProductApiClient;
    designId: string;
    owner?: string;
    surfaceId: string;
}

/** Apply the photo, placement and printing settings to a new single-area surface. */
export async function configureSurface(
    target: DesignSurface, surface: MockupSurface, technology: PrintingTechnology
): Promise<void> {
    await attachMockup(target, surface);
    await positionPrintArea(target, surface);
    await applyTechnology(target, technology);
}

async function attachMockup({ client, designId, surfaceId, owner }: DesignSurface, { image, dpi }: MockupSurface) {
    const file = { data: await openAsBlob(image), fileName: basename(image) };
    await client.updateDesignSurfaceDownMockup(designId, surfaceId, owner, undefined, 0, 0, dpi, dpi, file);
}

async function positionPrintArea({ client, designId, surfaceId, owner }: DesignSurface, { area }: MockupSurface) {
    const [printArea] = await client.getDesignPrintAreas(designId, surfaceId, owner);
    if (!printArea?.id) throw new Error("Missing print area on surface " + surfaceId);

    await client.updateDesignPrintArea(designId, printArea.id, owner, undefined, {
        surfaceId,
        position: { left: points(area.x_mm), top: points(area.y_mm) }
    });
}

async function applyTechnology({ client, designId, surfaceId, owner }: DesignSurface, technology: PrintingTechnology) {
    const containers = await client.getDesignSurfaceContainers(designId, surfaceId, owner);
    const main = containers.find(container => container.name === "Main");
    if (!main?.id) throw new Error("Missing Main container on surface " + surfaceId);

    await client.updateDesignSurfaceContainer(
        designId, main.id, surfaceId, owner, undefined, containerSettings(technology)
    );
}
