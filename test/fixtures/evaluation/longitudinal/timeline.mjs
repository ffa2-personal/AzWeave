// Six months of the fictional "Contoso Claims" platform, July to December 2026.
// Everything here is synthetic. scripts/evaluation/longitudinal.mjs replays the
// steps in order through the real MCP write tools in an isolated library.
//
// `date` and `by` describe the simulated calendar and contributor. The replay
// passes them to the product ONLY where a tool accepts them (decision `date`
// and `owner`, question `owner` and `due`, evidence and snapshot times,
// baseline `evaluatedAt`, `approvedAt` and `reviewer`). Whether anything else
// about who and when survives is what the evaluation measures.
//
// Step kinds
//   create   create_diagram with the text of `source`
//   read     the session reads the saved file and remembers its revision
//   call     one MCP write tool with the session's remembered revision
//   edit     read_diagram, drop the lines matching `remove`, update_diagram
//   keep     the user saves a file beside the diagram (the product returns
//            companions, evidence, baselines and contracts for the user to keep
//            and stores none of them)
//   evidence keep an evidence bundle; new records get the current design digest
//   approve  prepare_baseline (submit) then approve_baseline; keep the record
//   stale    a write with the revision the session read earlier; must be refused
//   close    the session ends (interrupted); nothing it knew is carried over
//   studio   a Studio download returns: compare_studio_copy then save_studio_copy
//   contract build_contract (approved) and keep the package
//   drift    compare_implementation against a kept snapshot (read-only)

export const diagram='Contoso Claims.azweave'
export const kept={
  spec:'Contoso Claims.spec.json',
  evidence:'Contoso Claims.evidence.json',
  contract:'Contoso Claims.contract.json',
  iac:'Contoso Claims.snapshot-iac.json',
  observed:'Contoso Claims.snapshot-observed.json'
}

export const contributors={
  avery:{name:'Avery Chen',role:'Solution Engineer, works in Studio'},
  jordan:{name:'Jordan Okafor',role:'Partner architect, works in Studio'},
  'assistant-a':{name:'assistant-a',role:'Assistant session A over MCP'},
  'assistant-b':{name:'assistant-b',role:'Assistant session B over MCP'}
}
// People named inside records. They are not the contributors who typed them.
export const reviewers={july:'Priya Natarajan',november:'Marek Novak'}

export const steps=[
  // July: cost comes first.
  {id:'S01',date:'2026-07-06',by:'avery',do:'create',source:'claims-v1.azweave',note:'First draft for the cost-led pilot.'},
  {id:'S02',date:'2026-07-06',by:'avery',do:'keep',file:'spec',from:'spec-1-july.json',note:'Companion with the cost ceiling as a mandatory principle.'},
  {id:'S03',date:'2026-07-08',by:'assistant-a',do:'read'},
  {id:'S04',date:'2026-07-08',by:'assistant-a',do:'call',tool:'record_question',
    args:{id:'cache-need',text:'Does the Claims API need a session cache, or are its tokens stateless?',on:'cache',owner:'Contoso app team',due:'2026-07-31'}},
  {id:'S05',date:'2026-07-08',by:'assistant-a',do:'call',tool:'record_question',
    args:{id:'cost-owner',text:'Which team approves the monthly cost ceiling for the pilot?',owner:'Contoso finance',due:'2026-07-17'}},
  {id:'S06',date:'2026-07-14',by:'avery',do:'read'},
  {id:'S07',date:'2026-07-14',by:'avery',do:'call',tool:'record_decision',
    args:{id:'single-region',title:'Run in a single region to stay under the cost ceiling',status:'agreed',owner:'Contoso finance',date:'2026-07-14',
      rationale:'Cost is the first priority for the pilot. A second region doubles the compute spend.'}},
  {id:'S08',date:'2026-07-14',by:'avery',do:'call',tool:'record_decision',
    args:{id:'cache-tier',title:'Keep the session cache on the Basic tier',status:'agreed',on:'cache',owner:'Contoso app team',date:'2026-07-14',
      rationale:'The pilot has few concurrent users.'}},
  {id:'S09',date:'2026-07-14',by:'avery',do:'call',tool:'record_decision',
    args:{id:'private-sql',title:'Reach the claims database over a private endpoint',status:'agreed',on:'api -> db',owner:'Contoso network team',date:'2026-07-14',
      rationale:'Claims data must not cross the public internet.'}},
  {id:'S10',date:'2026-07-14',by:'avery',do:'call',tool:'record_question',
    args:{id:'cost-owner',text:'Which team approves the monthly cost ceiling for the pilot?',status:'answered',
      answer:'Contoso finance approves it each quarter.',decision:'single-region'}},
  {id:'S11',date:'2026-07-20',by:'avery',do:'evidence',records:['evidence-july.json'],note:'Restore drill of 18 July, valid until 18 October.'},
  {id:'S12',date:'2026-07-21',by:'avery',do:'approve',as:'july',reviewer:'Priya Natarajan',
    evaluatedAt:'2026-07-21T09:00:00Z',approvedAt:'2026-07-21T10:00:00Z'},

  // August: a rename.
  {id:'S13',date:'2026-08-11',by:'assistant-a',do:'read'},
  {id:'S14',date:'2026-08-11',by:'assistant-a',do:'call',tool:'rename_node',withSpec:true,args:{id:'db',to:'claimsdb'}},
  {id:'S15',date:'2026-08-11',by:'avery',do:'keep',file:'spec',from:'spec-2-august.json',note:'Companion links and checks follow the rename.'},

  // September: an interrupted assistant session and a concurrent Studio edit.
  {id:'S16',date:'2026-09-02',by:'assistant-a',do:'read',note:'Session A starts work on the portal identity.'},
  {id:'S17',date:'2026-09-02',by:'jordan',do:'read'},
  {id:'S18',date:'2026-09-02',by:'jordan',do:'call',tool:'set_field',args:{node:'api',field:'owner',value:'Claims squad'}},
  {id:'S19',date:'2026-09-02',by:'assistant-a',do:'stale',tool:'set_field',args:{node:'portal',field:'identity',value:'system-assigned'},
    note:'Session A writes with the revision it read before the Studio edit.'},
  {id:'S20',date:'2026-09-02',by:'assistant-a',do:'close',note:'Session A is interrupted. Its intended portal edit was never saved.'},
  {id:'S21',date:'2026-09-15',by:'assistant-b',do:'read',note:'Session B starts from the saved file only.'},
  {id:'S22',date:'2026-09-15',by:'assistant-b',do:'call',tool:'record_question',
    args:{id:'cache-need',text:'Does the Claims API need a session cache, or are its tokens stateless?',status:'answered',
      answer:'No. The tokens are stateless, so the session cache is not needed.'}},
  {id:'S23',date:'2026-09-15',by:'assistant-b',do:'edit',remove:['^cache: ','^api -> cache'],note:'The session cache and its connection are removed.'},

  // October: an outage changes the priority from cost to resilience.
  {id:'S24',date:'2026-10-06',by:'jordan',do:'read'},
  {id:'S25',date:'2026-10-06',by:'jordan',do:'call',tool:'set_field',args:{field:'availability',value:'99.95%'}},
  {id:'S26',date:'2026-10-06',by:'jordan',do:'call',tool:'set_field',args:{field:'recovery-time',value:'30m'}},
  {id:'S27',date:'2026-10-06',by:'jordan',do:'call',tool:'record_decision',
    args:{id:'zone-redundant',title:'Run zone-redundant in West Europe',status:'agreed',owner:'Contoso CTO office',date:'2026-10-06',supersedes:'single-region',
      rationale:'After the September outage Contoso ranks resilience above cost.'}},
  {id:'S28',date:'2026-10-06',by:'jordan',do:'call',tool:'record_decision',
    args:{id:'single-region',title:'Run in a single region to stay under the cost ceiling',status:'superseded'}},
  {id:'S29',date:'2026-10-06',by:'jordan',do:'keep',file:'spec',from:'spec-3-october.json',
    note:'The cost ceiling is retired and zone resilience becomes mandatory. The July companion is overwritten.'},
  // 18 October: the July restore drill expires. Nothing is written.

  // November: the new design is built, drilled and approved.
  {id:'S30',date:'2026-11-03',by:'jordan',do:'call',tool:'set_field',args:{node:'api',field:'redundancy',value:'zone-redundant'}},
  {id:'S31',date:'2026-11-03',by:'jordan',do:'call',tool:'set_field',args:{node:'claimsdb',field:'redundancy',value:'zone-redundant'}},
  {id:'S32',date:'2026-11-10',by:'jordan',do:'evidence',records:['evidence-july.json','evidence-november.json'],
    note:'Restore drill of 8 November for the new design. The July record stays in the bundle.'},
  {id:'S33',date:'2026-11-12',by:'jordan',do:'approve',as:'november',previous:'july',reviewer:'Marek Novak',
    evaluatedAt:'2026-11-12T09:00:00Z',approvedAt:'2026-11-12T10:00:00Z'},
  {id:'S34',date:'2026-11-12',by:'jordan',do:'contract',baseline:'november',asOf:'2026-11-12T10:00:00Z'},
  {id:'S35',date:'2026-11-25',by:'assistant-b',do:'keep',file:'iac',from:'snapshot-iac.json'},
  {id:'S36',date:'2026-11-25',by:'assistant-b',do:'keep',file:'observed',from:'snapshot-observed.json'},
  {id:'S37',date:'2026-11-25',by:'assistant-b',do:'drift',snapshot:'iac',baseline:'november',asOf:'2026-11-25T09:00:00Z',maxAgeMs:604800000},
  {id:'S38',date:'2026-11-25',by:'assistant-b',do:'drift',snapshot:'observed',baseline:'november',asOf:'2026-11-25T09:00:00Z',maxAgeMs:604800000},
  {id:'S39',date:'2026-11-25',by:'assistant-b',do:'read'},
  {id:'S40',date:'2026-11-25',by:'assistant-b',do:'call',tool:'record_question',
    args:{id:'drift-api',text:'The observed Claims API runs in northeurope without a managed identity. Does Contoso accept this?',on:'api',
      owner:'Contoso platform team',due:'2026-12-15'}},

  // December: edits after the approval.
  {id:'S41',date:'2026-12-01',by:'avery',do:'studio',replace:['connectivity: private-endpoint','connectivity: public'],
    note:'A Studio copy returns with the SQL connection made public for a migration test.'},
  {id:'S42',date:'2026-12-08',by:'jordan',do:'read'},
  {id:'S43',date:'2026-12-08',by:'jordan',do:'call',tool:'set_field',args:{node:'api',field:'redundancy',value:'none'},
    note:'Zone redundancy is taken off the API although the agreed decision still stands.'}
]

// The new architect reads the library on this date.
export const readAt='2026-12-20T09:00:00Z'
