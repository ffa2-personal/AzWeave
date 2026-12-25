param name string
param location string
param sku string
param tags object

resource site 'Microsoft.Web/staticSites@2024-04-01' = {
  name: name
  location: location
  tags: tags
  sku: {
    name: sku
    tier: sku
  }
  properties: {
    // Response headers and caching come from web/staticwebapp.config.json.
    allowConfigFileUpdates: true
    // Only the production address exists. No public preview copies.
    stagingEnvironmentPolicy: 'Disabled'
  }
}

output name string = site.name
output url string = 'https://${site.properties.defaultHostname}'
