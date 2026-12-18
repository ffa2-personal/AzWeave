import {referenceArchitecture} from '../core/reference-architectures.mjs'
import aksBaseline from '../../knowledge/reference-architectures/aks-baseline.azweave'
import appServiceBaseline from '../../knowledge/reference-architectures/app-service-baseline.azweave'
import fabricMedallionLakehouse from '../../knowledge/reference-architectures/fabric-medallion-lakehouse.azweave'
import foundryChatBaseline from '../../knowledge/reference-architectures/foundry-chat-baseline.azweave'
import hubSpokeNetwork from '../../knowledge/reference-architectures/hub-spoke-network.azweave'

// One import per file in knowledge/reference-architectures; a test compares
// this list with the folder that the MCP server reads.
export const referenceStarters=Object.entries({
  'aks-baseline':aksBaseline,
  'app-service-baseline':appServiceBaseline,
  'fabric-medallion-lakehouse':fabricMedallionLakehouse,
  'foundry-chat-baseline':foundryChatBaseline,
  'hub-spoke-network':hubSpokeNetwork
}).map(([id,text])=>referenceArchitecture(id,text))
