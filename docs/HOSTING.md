# Host Studio on Azure

The hosted pilot is one Azure Static Web App on the Free plan. It serves public application files. Diagrams stay in each visitor's browser. See [AW-46](specs/AW-46-hosted-studio.md) for scope, results and limits.

You need the Azure CLI, the [Static Web Apps CLI](https://azure.github.io/static-web-apps-cli/) and permission to create a resource group.

## Create the resources

[main.bicep](../infra/main.bicep) creates the resource group and the site. Preview first, then create.

```powershell
az deployment sub what-if --subscription "<subscription>" -l eastus2 -n azweave-pilot -f infra/main.bicep
```

```powershell
az deployment sub create --subscription "<subscription>" -l eastus2 -n azweave-pilot -f infra/main.bicep --query properties.outputs.url.value -o tsv
```

Running it again changes nothing unless the Bicep changed. It never uploads or removes site files.

## Deploy the site

Build and test. `test:hosted` rebuilds the site first.

```powershell
npm ci; npm run test:hosted
```

Then upload. The deployment token stays in memory. Never save it in a file or paste it into a chat.

```powershell
$env:SWA_CLI_DEPLOYMENT_TOKEN = az staticwebapp secrets list -n swa-azweave-pilot -g rg-azweave-pilot --subscription "<subscription>" --query properties.apiKey -o tsv; swa deploy dist-web --env production --no-use-keychain; Remove-Item Env:SWA_CLI_DEPLOYMENT_TOKEN
```

Check the result, including that no diagram text is sent:

```powershell
node scripts/browser-hosted.mjs studio --url=https://<site address>
```

## Roll back

Check out the last good commit in a separate worktree, then build and deploy it with the same commands. Drafts are stored by the browser for each site address, so an update or rollback keeps them.

A different address has its own drafts. Diagrams saved at the `azurestaticapps.net` address do not appear at `azweave.com`. Download them before you set a default domain, because the old address then redirects.

## Connect azweave.com

1. In the Static Web App, open **Custom domains** and add `azweave.com` with **TXT** validation.
2. At the DNS provider, add the `TXT` record that Azure shows. Leave the mail records unchanged.
3. Once Azure accepts it, point `@` to the site address with an `ALIAS` record. Replace any existing `A`, `ALIAS` or redirect record for `@`.
4. Add `www.azweave.com` in Azure and a `CNAME` for `www` to the site address.
5. In **Custom domains**, set `azweave.com` as the default, so `www` and the `azurestaticapps.net` address redirect to it.

DNS changes can take up to 72 hours. Browsers show a security warning until Azure has issued the certificate. Azure issues and renews the certificate. Follow Microsoft's guide to [apex domains](https://learn.microsoft.com/azure/static-web-apps/apex-domain-external).

## Remove everything

This deletes the site for every visitor. Their drafts stay in their browsers but cannot be opened without the site.

```powershell
az group delete -n rg-azweave-pilot --subscription "<subscription>"
```
