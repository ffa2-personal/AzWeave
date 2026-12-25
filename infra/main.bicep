// Hosted Studio: one resource group and one Static Web App. It serves public
// application files only. Diagrams stay in each visitor's browser, so there is
// no database, storage account, function or secret here.
targetScope = 'subscription'

@description('Resource group to create or update.')
param resourceGroupName string = 'rg-azweave-pilot'

@description('Static Web App name.')
param siteName string = 'swa-azweave-pilot'

@description('Home region of the app. Its files are served globally.')
@allowed(['centralus', 'eastus2', 'westus2', 'westeurope', 'eastasia'])
param location string = 'eastus2'

@description('Free covers the pilot. Standard adds a service level agreement and is billed monthly.')
@allowed(['Free', 'Standard'])
param sku string = 'Free'

var tags = {
  app: 'azweave'
  environment: 'pilot'
}

resource group 'Microsoft.Resources/resourceGroups@2024-03-01' = {
  name: resourceGroupName
  location: location
  tags: tags
}

module site 'static-site.bicep' = {
  scope: group
  params: {
    name: siteName
    location: location
    sku: sku
    tags: tags
  }
}

output resourceGroupName string = group.name
output siteName string = site.outputs.name
output url string = site.outputs.url
