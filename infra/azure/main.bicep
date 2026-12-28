// Runs Guardian in live mode on Azure Container Apps with Azure Database for PostgreSQL.
// Nothing here has been deployed by the project yet. Review it, and expect cost for every resource.
targetScope = 'resourceGroup'

@description('Prefix for resource names. Lowercase letters and numbers.')
@minLength(3)
@maxLength(12)
param name string
param location string = resourceGroup().location
@description('Full image reference, for example myregistry.azurecr.io/guardian:0.5.0')
param image string
@description('Public address, such as https://guardian.contoso.com. It must match the redirect addresses in Entra ID.')
param baseUrl string
param homeTenantId string = tenant().tenantId
param signInClientId string
param collectorClientId string
@description('SHA-256 thumbprint of the collector certificate.')
param collectorCertThumbprint string
@secure()
param signInClientSecret string
@secure()
@description('Private key of the collector certificate in PEM format.')
param collectorKeyPem string
@secure()
@minLength(32)
param sessionSecret string
@secure()
@minLength(16)
param databasePassword string

var suffix = uniqueString(resourceGroup().id, name)
var dbUser = 'guardianadmin'

resource logs 'Microsoft.OperationalInsights/workspaces@2023-09-01' = {
  name: '${name}-logs'
  location: location
  properties: { sku: { name: 'PerGB2018' }, retentionInDays: 30 }
}

resource vnet 'Microsoft.Network/virtualNetworks@2024-05-01' = {
  name: '${name}-vnet'
  location: location
  properties: {
    addressSpace: { addressPrefixes: ['10.40.0.0/16'] }
    subnets: [
      { name: 'apps', properties: { addressPrefix: '10.40.0.0/23', delegations: [{ name: 'apps', properties: { serviceName: 'Microsoft.App/environments' } }] } }
      { name: 'db', properties: { addressPrefix: '10.40.2.0/28', delegations: [{ name: 'db', properties: { serviceName: 'Microsoft.DBforPostgreSQL/flexibleServers' } }] } }
    ]
  }
}
resource dns 'Microsoft.Network/privateDnsZones@2020-06-01' = {
  name: '${name}.private.postgres.database.azure.com'
  location: 'global'
}
resource dnsLink 'Microsoft.Network/privateDnsZones/virtualNetworkLinks@2020-06-01' = {
  parent: dns
  name: 'vnet'
  location: 'global'
  properties: { registrationEnabled: false, virtualNetwork: { id: vnet.id } }
}

// Reachable from the virtual network only.
resource pg 'Microsoft.DBforPostgreSQL/flexibleServers@2024-08-01' = {
  name: '${name}-pg-${suffix}'
  location: location
  sku: { name: 'Standard_B1ms', tier: 'Burstable' }
  properties: {
    version: '16'
    administratorLogin: dbUser
    administratorLoginPassword: databasePassword
    storage: { storageSizeGB: 32 }
    backup: { backupRetentionDays: 14, geoRedundantBackup: 'Disabled' }
    network: { delegatedSubnetResourceId: vnet.properties.subnets[1].id, privateDnsZoneArmResourceId: dns.id }
  }
  dependsOn: [dnsLink]
}
resource database 'Microsoft.DBforPostgreSQL/flexibleServers/databases@2024-08-01' = {
  parent: pg
  name: 'guardian'
}

resource env 'Microsoft.App/managedEnvironments@2024-03-01' = {
  name: '${name}-env'
  location: location
  properties: {
    appLogsConfiguration: { destination: 'log-analytics', logAnalyticsConfiguration: { customerId: logs.properties.customerId, sharedKey: logs.listKeys().primarySharedKey } }
    vnetConfiguration: { infrastructureSubnetId: vnet.properties.subnets[0].id }
    workloadProfiles: [{ name: 'Consumption', workloadProfileType: 'Consumption' }]
  }
}

resource app 'Microsoft.App/containerApps@2024-03-01' = {
  name: name
  location: location
  properties: {
    managedEnvironmentId: env.id
    configuration: {
      ingress: { external: true, targetPort: 3200, allowInsecure: false }
      secrets: [
        { name: 'database-url', value: 'postgres://${dbUser}:${uriComponent(databasePassword)}@${pg.properties.fullyQualifiedDomainName}:5432/guardian?sslmode=verify-full' }
        { name: 'session-secret', value: sessionSecret }
        { name: 'signin-secret', value: signInClientSecret }
        { name: 'collector-key', value: collectorKeyPem }
      ]
    }
    template: {
      // One replica: the rate limit is kept in memory per process.
      scale: { minReplicas: 1, maxReplicas: 1 }
      volumes: [{ name: 'keys', storageType: 'Secret', secrets: [{ secretRef: 'collector-key', path: 'collector.pem' }] }]
      containers: [
        {
          name: 'guardian'
          image: image
          resources: { cpu: json('0.5'), memory: '1Gi' }
          volumeMounts: [{ volumeName: 'keys', mountPath: '/keys' }]
          env: [
            { name: 'GUARDIAN_MODE', value: 'live' }
            { name: 'GUARDIAN_BASE_URL', value: baseUrl }
            { name: 'DATABASE_URL', secretRef: 'database-url' }
            { name: 'SESSION_SECRET', secretRef: 'session-secret' }
            { name: 'ENTRA_HOME_TENANT_ID', value: homeTenantId }
            { name: 'ENTRA_SIGNIN_CLIENT_ID', value: signInClientId }
            { name: 'ENTRA_SIGNIN_CLIENT_SECRET', secretRef: 'signin-secret' }
            { name: 'ENTRA_COLLECTOR_CLIENT_ID', value: collectorClientId }
            { name: 'ENTRA_COLLECTOR_CERT_PATH', value: '/keys/collector.pem' }
            { name: 'ENTRA_COLLECTOR_CERT_THUMBPRINT', value: collectorCertThumbprint }
          ]
          probes: [
            { type: 'Liveness', httpGet: { path: '/api/health', port: 3200 }, initialDelaySeconds: 20, periodSeconds: 30 }
            { type: 'Readiness', httpGet: { path: '/api/health', port: 3200 }, periodSeconds: 10 }
          ]
        }
      ]
    }
  }
  dependsOn: [database]
}

output address string = 'https://${app.properties.configuration.ingress.fqdn}'
