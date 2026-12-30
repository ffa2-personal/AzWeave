import {sources} from './guidance-sources.mjs'
import {dependencyRules} from './dependency-rules.mjs'
import {services} from './services.mjs'

// AzWeave editorial interpretations, not Microsoft policy. Match exact catalog
// codes, service roles or observable graph facts, never arbitrary label text.
function entry(id,title,refs,appliesWhen,rationale){
  return {id,title,appliesWhen,rationale,sources:refs.split(' ').map(key=>sources[key])}
}
const check=(match,pillar,question,...args)=>({kind:'review',match,pillar,question,...entry(...args)})
const flow=(from,to,label,...args)=>({kind:'suggestion',from,to,label,...entry(...args)})
export const checks=[
  check('unlabeled','Operational excellence','Which protocol, event or payload crosses this connection?',
    'flow-labels','Clarify data flows','flows','The meaning of an arrow is unclear without a label.',
    'Naming the payload or protocol makes a trust boundary easier to review. Avoid repeating an already obvious relationship.'),
  check('isolated','Operational excellence','Is this a standalone component or is a dependency missing?',
    'isolated','Check unconnected services','flows','This view is intended to trace an end-to-end request.',
    'An isolated service can hide a dependency. A service inventory can intentionally omit its connections.'),
  check('Storage','Reliability','What data loss and downtime can the business tolerate?',
    'restore','Define recovery objectives','recovery','The workload owns durable state that must survive a disruption.',
    'Recovery time and recovery point objectives (RTO and RPO) determine whether restore alone is enough. Test against those targets.'),
  check('Storage','Security','Which identities can read or change the data? What is the minimum access each requires?',
    'least-privilege','Limit data permissions','access','Applications, operators or users access persistent data.',
    'Separate read, write and administration permissions to limit the impact of a compromised identity.'),
  check('Compute','Performance efficiency','What peak request rate and latency target should drive scaling?',
    'capacity','Plan for peak demand','capacity','Load changes with time, customer growth or batch windows.',
    'Measured demand and resource limits help distinguish compute saturation from a downstream bottleneck.'),
  check('Compute','Operational excellence','Which traces and alerts let support isolate a failed request?',
    'observability','Trace end-to-end requests','monitoring','Requests span components or depend on external services.',
    'Correlated telemetry ties a customer-visible failure to a dependency. Decide which signals warrant paging.'),
  check('AI','Security','Which data and actions can the agent access on the caller’s behalf?',
    'agent-access','Constrain agent permissions','access tools','An AI workload invokes tools or retrieves protected data.',
    'Tool authorization must reflect caller permissions. A shared agent identity can expose data beyond one user’s scope.'),
  check('Messaging','Reliability','Which failures are transient? How do consumers handle duplicate or exhausted retries?',
    'delivery','Bound message retries','retry consumers','A failed operation may be retried or a message redelivered.',
    'Repeated delivery can repeat side effects. Bound retries, use backoff and design idempotent processing.'),
  check(['Analytics','Reporting'],'Cost optimization','Which refresh windows and concurrent workloads determine capacity?',
    'analytics-cost','Model analytics costs','cost direct','Data processing and reporting workloads share capacity.',
    'Overlapping demand can change the capacity required. Compare expected cost with measured utilization.'),
  check('Gateway','Security','Where are tokens checked and how is direct backend access restricted?',
    'gateway-access','Check API ingress','gateway api','A gateway is the intended enforcement point for public APIs.',
    'A route around the gateway can bypass shared checks. Application authorization still belongs with the workload.'),
  check({src:['azure:front-door-and-cdn-profiles','azure:application-gateways'],dst:'Compute'},'Security',
    "How is direct access to the origin restricted so traffic can't bypass the edge?",
    'front-door-origin','Restrict access to the origin','origin web','Front Door or Application Gateway forwards traffic directly to a compute service.',
    'Clients that reach the origin directly can bypass edge filtering. Check which network paths and callers the origin accepts.'),
  check({src:'Compute',dst:['azure:azure-openai','azure:foundry-models','azure:ai-foundry']},'Security',
    'Where are prompts and responses filtered, and who reviews blocked content?',
    'content-safety','Filter prompts and responses','safety guardrails','An application sends prompts directly to a generative model.',
    'Harmful prompts or completions can reach users unless a filter checks both directions. Decide who reviews blocked content and how users contest a decision.'),
  check('azure:virtual-networks','Networking','Who owns routing, DNS and connectivity to other networks?',
    'network-ownership','Define the network boundary','network hub','Workloads need shared connectivity or hybrid routing.',
    'A shared hub can centralize DNS and inspection, but adds dependencies. A standalone network might not need a hub.'),
  check('azure:private-endpoints','Networking','From each client network, does the service hostname resolve to its private IP?',
    'private-dns','Validate private DNS resolution','privateDns network','A workload accesses a service via Private Link and no private DNS zone is linked to the network of its private endpoint.',
    'A private endpoint alone does not establish name resolution. Check private DNS zone links and forwarding from connected networks.'),
  check('fabric:purview','Governance','Who defines classification policy and who remediates exceptions?',
    'governance','Assign governance responsibilities','governance','Multiple teams share responsibility for data governance.',
    'A catalog does not assign accountability. Clarify the authority of the governance team and workload owners.'),
  check('azure:app-services','Reliability','How much of the time must the web application be available, and what does an outage cost?',
    'web-baseline','Compare the App Service baseline','web recovery','The web application must continue serving through a zone outage.',
    'Redundant compute alone cannot meet an end-to-end availability target. Compare the database, ingress and network paths too.'),
  check({src:'azure:app-services',dst:'azure:sql-database'},'Security','Can the application use managed identity with a least-privileged database user?',
    'managed-sql','Review App Service authentication to SQL','identity access','App Service accesses Azure SQL Database, directly or through network hops, and the design does not declare the application\'s permission on that database for every authenticated call.',
    'Managed identity removes application-managed database passwords. The database still needs an authorized principal and suitable grants.'),
  check('azure-boundary','Governance','Which responsibilities belong to the platform team and which to the workload team?',
    'landing-zone','Clarify landing zone ownership','landing governance','An Azure workload is being onboarded into a governed environment.',
    'Platform services and workload controls often have different owners. A diagram container alone does not identify a subscription or landing zone.'),
  check({src:'azure:foundry-agent-service',dst:'azure:cognitive-search'},'Performance efficiency','How will you measure retrieval relevance separately from answer quality?',
    'rag-evaluation','Evaluate retrieval and generation','rag','An agent grounds responses using a search index.',
    'Poor retrieval and poor generation require different fixes. Evaluate each stage against representative customer queries.')
]
export const patterns=[
  flow('Gateway','azure:app-services','Forward HTTPS requests',
    'api-backend','Route requests to a web API','gateway api','An HTTP backend is needed and App Service is the selected host.',
    'Centralizing shared API policies avoids duplicating gateway logic. Reuse an existing backend when one already serves the API.'),
  flow('Compute','azure:application-insights','Request telemetry',
    'tracing','Instrument request dependencies','telemetry monitoring','You need application-level traces and have no equivalent telemetry route.',
    'Request and dependency spans help isolate latency. Check ingestion costs, sampling and sensitive fields before exporting traces.'),
  flow('Compute','azure:sql-database','Read and write records',
    'relational','Persist transactional records','web access','The workload requires relational transactions and Azure SQL fits the data model.',
    'A managed relational store separates application scaling from persistent state. Do not add one merely because compute is present.'),
  flow('Compute','azure:azure-service-bus','Queue work',
    'load-leveling','Buffer bursts with a queue','queue worker','Work can finish asynchronously and demand can exceed downstream capacity.',
    'A queue smooths bursts but introduces delay and backlog. Keep work synchronous if the caller needs the completed result immediately.'),
  flow('azure:azure-service-bus','azure:function-apps','Process messages',
    'message-trigger','Process queued work','bus consumers','Messages can trigger independent, bounded units of work.',
    'A Service Bus trigger starts processing on arrival. Plan for duplicates, concurrency limits and ordering requirements.'),
  flow('azure:data-factories','azure:storage-accounts','Land files',
    'blob-landing','Land files in Blob Storage','data','A pipeline needs a durable file landing area.',
    'Staging files can support replay and separate ingestion from transformation. Direct copy avoids an extra retained copy.'),
  flow('fabric:pipeline','fabric:lakehouse','Load tables',
    'lake-copy','Load Fabric Lakehouse tables','lake','A pipeline must copy data into managed lakehouse tables.',
    'Copy activity materializes data for downstream processing. Check format support and whether a copy is necessary.'),
  flow('fabric:lakehouse','fabric:semantic-model','Curated data',
    'lake-model','Model lakehouse data','direct','Analysts need reusable measures on supported Delta tables.',
    'Direct Lake can avoid a separate import copy. Check capacity limits and compare storage modes before choosing it.'),
  flow('fabric:semantic-model','fabric:power-bi','Report measures',
    'shared-model','Reuse report measures','reports','Power BI reports should share definitions and access rules.',
    'A shared semantic model centralizes measures. Confirm ownership and row-level access before reuse.'),
  flow('azure:foundry-agent-service','azure:cognitive-search','Retrieve grounding documents',
    'grounding','Ground answers in enterprise search','rag tools','Answers depend on content from an indexed document collection.',
    'Retrieval can supply current context. Validate relevance and enforce document permissions; an index alone does not guarantee correct answers.'),
  flow('azure:foundry-agent-service','azure:azure-openai','Generate response',
    'model-call','Show a model dependency','tools','A supported Azure OpenAI deployment is the chosen model for this agent.',
    'Making the inference path explicit helps reviewers ask about latency, deployment region and model access. Other model providers are possible.'),
  flow('power:copilot-studio','fabric:data-agent','Ask a data question',
    'data-agent','Delegate analytics questions','agent','A Copilot Studio agent needs answers from supported Fabric sources.',
    'A Fabric data agent can serve analytical questions. Confirm the integration prerequisites and user access to underlying data.')
]
// Compare .azweave requirements with declared fields; conditions are in
// intelligence.mjs. `match` limits a check to service roles. Braces in a
// question are filled from the finding. `recoveryServices` are the icons
// that count as a backup or recovery service. A fact that answers a question
// is reported in the review's `settled` list, never as a finding.
export const recoveryServices=['azure:recovery-services-vaults','azure:backup-vault']
export const modelChecks=[
  check(undefined,'Governance','Does {id} in {region} store or replicate data covered by the {residency} residency requirement?',
    'residency-region','Compare regions with data residency','residency regions','A data residency requirement is declared and a service is placed in a region outside that geography.',
    'A geography is a data residency boundary. A service outside it may still be acceptable if it holds none of the covered data.'),
  check('Storage','Governance','Where will {id} store its data and backups?',
    'residency-unplaced','Place data stores for residency','residency regions','A data residency requirement is declared and a data store has no declared region.',
    'Residency cannot be reviewed until each store has a location. Replicas and backups can reside in a different region from the primary.'),
  check(['Compute','Storage'],'Reliability','Which redundancy for {id} supports the {availability} target, including its dependencies?',
    'availability-redundancy','Match redundancy to the availability target','targets redundancy','The availability target is 99.9% or higher and a compute or storage service declares no redundancy, or declares it as none.',
    'A composite target depends on every component in the path. Record the redundancy each one needs, or why a single instance is enough.'),
  check('Storage','Reliability','How will {id} meet a {rpo} recovery point: backups, geo-replication or both?',
    'rpo-redundancy','Match data protection to the recovery point','recovery redundancy','The recovery point objective is one hour or less and a data store declares no redundancy.',
    'A short recovery point limits how much recent data a restore may lose. Backup frequency and replication lag both count against it.'),
  check(undefined,'Security','Which connections from {id} use its {identity} identity?',
    'identity-unused','Trace where an identity is used','managedIdentity access','A service declares an identity but no outgoing connection declares authentication and no incoming connection uses that identity.',
    'An identity grants nothing until a destination authorizes it. Declaring authentication on each call shows where it needs permissions.'),
  check(undefined,'Security','Which managed identity does {src} use to reach {dst}?',
    'auth-without-identity','Name the calling identity','managedIdentity access','A connection declares managed-identity authentication and its source service declares no identity.',
    'A call can use a system-assigned or a user-assigned identity. Each has a different lifecycle and its own role assignments.'),
  check('Storage','Reliability','Which service protects {id}, and how often are restores tested?',
    'backup-target','Show what protects each data store','recovery backup','A recovery time or recovery point is declared, no backup or recovery service is shown, and the data store is not connected to a replica of the same service in another region.',
    'A recovery target needs an owner for backups and restores. Many data services include built-in backups, so a vault is not always required. Test restores against the target.'),
  check(undefined,'Security','Is public network access acceptable for {data} data between {src} and {dst}?',
    'sensitive-public','Review public access for sensitive data','networkSecurity','A connection declares confidential or restricted data and public connectivity.',
    'Public endpoints can expose a service to unexpected callers. Check whether the flow can stay private and which controls restrict access if it must be public.'),
  check(undefined,'Reliability','How does {dst} handle duplicate deliveries from {src} without repeating side effects?',
    'repeat-delivery','Handle repeated deliveries','consumers retry','An event or batch explicitly declares at-least-once delivery.',
    'A receiver may see the same item more than once. Identify the key used to recognize a repeat and decide how to handle partial processing.')
]
const normalize=text=>text.toLowerCase().replace(/[-_:./]+/g,' ')
// A lookup has no finding to fill the braces from, so it reads generically.
const generic={id:'this service',region:'its region',residency:'declared',availability:'declared availability',rpo:'declared',
  identity:'declared',src:'the caller',dst:'the target',data:'sensitive'}
const general=modelChecks.map(item=>({...item,question:item.question.replace(/\{(\w+)\}/g,(_,key)=>generic[key])}))
const entries=[...checks,...general,...patterns,...dependencyRules].map(item=>{
  const keys=[item.from,item.to,...[item.match].flatMap(m=>m?.src?[m.src,m.dst]:m)].flat().filter(Boolean)
  const names=services.filter(s=>keys.includes(s.icon)||keys.includes(s.role)).map(s=>s.title+' '+s.icon)
  const refs=item.sources.map(s=>s.collection+' '+s.title)
  const keywords=[item.id,item.title,item.pillar,item.label,...refs,...names,...keys]
  const text=normalize([...keywords,item.question,item.rationale,item.appliesWhen].join(' '))
  return {item,text,title:normalize(item.title)}
})
// Words architects use for a subject the entries name differently.
const synonyms={failover:'recovery',disaster:'recovery',dr:'recovery',outage:'recovery',backup:'recovery',standby:'recovery',
  audit:'monitoring',logging:'monitoring',logs:'monitoring',alerting:'monitoring',alert:'monitoring',telemetry:'monitoring',
  vpn:'network',expressroute:'network',hybrid:'network',spike:'demand',spikes:'demand',peak:'demand',scale:'demand',scaling:'demand',
  queue:'message',queues:'message',idempotent:'duplicate',streaming:'message',login:'identity',signin:'identity',compliance:'governance',residency:'residency'}
const filler=new Set(['a','an','and','the','of','for','in','on','to','with','azure','microsoft','how','is','what','region','design'])
export function guidance(query=''){
  const terms=normalize(query).trim().split(/\s+/)
  const exact=entries.filter(({text})=>terms.every(term=>text.includes(term)))
    .sort((a,b)=>terms.reduce((sum,t)=>sum+Number(b.title.includes(t))-Number(a.title.includes(t)),0))
  if(exact.length)return exact.map(({item})=>item)
  // Nothing has every word: the entries that share the most, by meaning too.
  const wanted=terms.filter(t=>!filler.has(t)).map(t=>[t,synonyms[t]].filter(Boolean))
  return entries.map(entry=>({entry,score:wanted.reduce((sum,words)=>sum+(words.some(w=>entry.title.includes(w))?2:words.some(w=>new RegExp(`\\b${w}`).test(entry.text))?1:0),0)}))
    .filter(({score})=>score>0).sort((a,b)=>b.score-a.score).slice(0,5).map(({entry})=>entry.item)
}
