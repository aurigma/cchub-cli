import { DesignAtomsPrintProductApiClient } from "@aurigma/axios-design-atoms-api-client";
import { injectable } from "tsyringe";

interface IndexedDesignSurface {
    id: string;
    index: number;
}

@injectable()
export class DesignSurfacesService {
    public async listOrdered(
        client: DesignAtomsPrintProductApiClient,
        designId: string,
        tenantId: number
    ): Promise<IndexedDesignSurface[]> {
        const surfaces = await client.getDesignSurfaces(designId, null, tenantId);
        return surfaces.map(({ id, index }) => {
            if (!id || index == null) {
                throw new Error(`Design ${designId} returned a surface without an ID or index.`);
            }
            return { id, index };
        }).sort((a, b) => a.index - b.index);
    }
}
