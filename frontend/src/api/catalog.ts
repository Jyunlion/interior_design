import type { CatalogInput, CatalogItem, QuoteBundle, QuoteBundleInput, QuoteBundleItems, DeletedCatalogResult, StarterCatalogResult, CatalogAdjustment, CatalogPriceAdjustInput, CatalogPriceAdjustResult, UndoneCatalogAdjustment } from './types.ts'
import { request } from './request.ts'
import { catalogInput, quoteBundleInput, quoteBundleNameInput, catalogPriceAdjustInput } from './pageInputs.ts'

export const catalogApi = {
  wholeCatalog: () => request<CatalogItem[]>('GET', '/catalog?all=true'),
  listCatalog: (query: string) => request<CatalogItem[]>('GET', `/catalog?q=${encodeURIComponent(query)}`),
  createCatalogItem: (input: CatalogInput) => request<CatalogItem>('POST', '/catalog', catalogInput(input)),
  updateCatalogItem: (id: number, input: CatalogInput) => request<CatalogItem>('PUT', `/catalog/${id}`, catalogInput(input)),
  deleteCatalogItem: (id: number) => request<void>('DELETE', `/catalog/${id}`),
  addStarterCatalog: () => request<StarterCatalogResult>('POST', '/catalog/starter'),
  deleteUnpricedCatalog: () => request<DeletedCatalogResult>('DELETE', '/catalog/unpriced'),
  previewCatalogPriceAdjust: (input: CatalogPriceAdjustInput) => request<CatalogPriceAdjustResult>('POST', '/catalog/price-adjust/preview', catalogPriceAdjustInput(input)),
  adjustCatalogPrices: (input: CatalogPriceAdjustInput) => request<CatalogPriceAdjustResult>('POST', '/catalog/price-adjust', catalogPriceAdjustInput(input)),
  lastCatalogAdjustment: () => request<{ last: CatalogAdjustment | null }>('GET', '/catalog/price-adjust'),
  undoCatalogAdjustment: (id: number) => request<UndoneCatalogAdjustment>('POST', `/catalog/price-adjust/${id}/undo`),
  listQuoteBundles: () => request<QuoteBundle[]>('GET', '/quote-bundles'),
  createQuoteBundle: (input: QuoteBundleInput) => request<QuoteBundle>('POST', '/quote-bundles', quoteBundleInput(input)),
  renameQuoteBundle: (id: number, name: string) => request<QuoteBundle>('PUT', `/quote-bundles/${id}`, quoteBundleNameInput({ name })),
  deleteQuoteBundle: (id: number) => request<void>('DELETE', `/quote-bundles/${id}`),
  quoteBundleItems: (id: number) => request<QuoteBundleItems>('GET', `/quote-bundles/${id}/items`),
}
