// The tools a Solution Engineer uses to prepare, revise and hand over a design.
// New connections start with these; see docs/specs/AW-54-mcp-core.md. A new
// core tool replaces one. test/core-tools.test.mjs holds the limit.
export const coreTools=[
  'get_agent_guide','list_diagrams','read_diagram','inspect_diagram',
  'service_catalog','azure_resource_types','architecture_guidance','azweave_reference','d2_reference',
  'check_draft','review_design','evaluate_architecture',
  'create_diagram','update_diagram','set_field','rename_node','compare_designs',
  'record_decision','record_question','set_intent',
  'design_summary','render_diagram','open_in_studio','compare_studio_copy','save_studio_copy'
]
export const corePrompts=['research_dependencies','design_architecture','review_architecture','prepare_customer_meeting','notes_to_azweave','whats_undecided']

// The guide and some tool descriptions cover the full set.
export const coreNote='This session has the core tools. Where the guide or a tool names another one, use check_draft for compile_azweave, validate_d2, check_layout and propose_design, and service_catalog for search_icons. For any other missing tool, tell the user that it needs a connection with --tools=all, or that Studio can do it by hand. Never replace a file to work around a missing tool.'

// No option offers every tool, so connections made before the core keep working.
export function coreOnly(argv){
  const values=argv.filter(arg=>arg==='--tools'||arg.startsWith('--tools='))
  if(values.some(arg=>!['--tools=core','--tools=all'].includes(arg)))throw Error('Use --tools=core or --tools=all.')
  return values.at(-1)==='--tools=core'
}
