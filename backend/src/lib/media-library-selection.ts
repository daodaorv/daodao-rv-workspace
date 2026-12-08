const domains = ['media-library', 'vehicle-models', 'vehicles', 'campsites', 'tours', 'content-pages', 'help', 'rental-rules', 'value-fees', 'stores', 'special-offers', 'mall']

export function publicLibraryPrefixes(pathPrefix: string) {
  return domains.map(domain => [pathPrefix, 'public', domain].filter(Boolean).join('/') + '/')
}
