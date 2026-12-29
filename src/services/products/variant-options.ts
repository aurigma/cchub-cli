import type { BackOfficeApiClient as Api } from "@aurigma/axios-backoffice-api-client";
import type { PreparedVariant } from "../../types/prepared-product";

const dimensions = [
    { title: "Printing Technology", value: (v: PreparedVariant) => v.technology.name },
    { title: "Position", value: (v: PreparedVariant) => v.position },
    { title: "Color", value: (v: PreparedVariant) => v.color }
];

/** Build the three option lists in the order used by the importer. */
export function productOptions(variants: PreparedVariant[]): Api.CreateProductOptionDto[] {
    return dimensions.map(({ title, value }) => ({
        title, useForDesignBinding: true, useForMockupBinding: false, useForDocumentBinding: false,
        values: [...new Set(variants.map(value))].map(value => ({ value, title: value, description: "" }))
    }));
}

export interface BindingOption {
    optionUID: string;
    optionValueUIDs: string[];
}

/** Resolve every label to its BackOffice UID before creating designs. */
export function bindingOptions(variant: PreparedVariant, options: Api.ProductOptionDto[]): BindingOption[] {
    return dimensions.map(({ title, value }) => {
        const option = options.find(o => o.title === title);
        const selected = option?.productOptionValues?.find(v =>
            (v.simpleOptionValue?.value ?? v.title) === value(variant));
        if (!option?.uid || !selected?.uid) throw new Error("Missing " + title + ": " + value(variant));
        return { optionUID: option.uid, optionValueUIDs: [selected.uid] };
    });
}

function variantKey(variant: Api.ProductVariantDto) {
    return JSON.stringify(dimensions.map(d => variant.productVariantOptions?.find(o =>
        o.productOptionTitle === d.title)?.productOptionValueTitle));
}

interface SkuAssignment {
    sku: string;
    variantUIDs: string[];
}

/** Match every option combination once. Different combinations may share a SKU. */
export function skuAssignments(variants: PreparedVariant[], productVariants: Api.ProductVariantDto[]): SkuAssignment[] {
    const remaining = new Map(variants.map(variant => [
        JSON.stringify(dimensions.map(dimension => dimension.value(variant))),
        variant.sku
    ]));
    if (remaining.size !== variants.length) throw new Error("Duplicate input variant options.");

    const seen = new Set<string>();
    const bySku = new Map<string, string[]>();
    for (const variant of productVariants) {
        const key = variantKey(variant);
        const sku = remaining.get(key);
        if (!variant.uid || seen.has(variant.uid) || sku === undefined) {
            throw new Error("Duplicate or unexpected product variant " + variant.uid + " with options " + key);
        }
        seen.add(variant.uid);
        remaining.delete(key);

        const ids = bySku.get(sku) ?? [];
        ids.push(variant.uid);
        bySku.set(sku, ids);
    }
    if (remaining.size) throw new Error("Missing product variant for options " + remaining.keys().next().value);

    return Array.from(bySku, ([sku, variantUIDs]) => ({ sku, variantUIDs }));
}
