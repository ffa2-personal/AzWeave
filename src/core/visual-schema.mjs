import {languages} from './node-label.mjs'
import {z} from 'zod'
import {constraints,relations} from './designers.mjs'
import {presets} from './named-views.mjs'

const object=z.strictObject
const line=z.string().trim().min(1).max(500).regex(/^[^\r\n]+$/)
const id=z.string().min(1).max(2048)
const ids=z.array(id).max(10000)
const index=z.number().int().nonnegative()
const delta=z.union([z.literal(-1),z.literal(1)])
const fields=object({src:id,dst:id,label:line,reply:z.boolean().optional(),group:z.union([id,z.literal('')]).optional()})
const annotation=z.enum(['note','wait'])
const action=(op,shape)=>object({op:z.literal(op),...shape})
const sequence=z.discriminatedUnion('op',[
  action('actor',{index,name:line}),action('moveActor',{index,to:index}),action('removeActor',{index}),
  action('add',{index,fields}),action('edit',{index,fields}),action('duplicate',{index}),
  action('delete',{index}),action('move',{index,delta}),
  action('annotation',{index,actor:id,kind:annotation,value:line}),action('removeAnnotation',{index,kind:annotation}),
  action('span',{index,end:index,actor:id}),action('moveSpan',{key:id,delta}),action('removeSpan',{key:id}),
  action('wrap',{index,end:index,name:line,guard:line}),action('addBranch',{group:id,guard:line,fields}),
  action('renameBranch',{group:id,name:line,guard:line}),action('moveBranch',{group:id,delta}),
  action('removeBranch',{group:id})
]).describe('Zero-based actor or message index. Actor at length appends. End is inclusive. Use branch IDs and span keys from inspect_visual.')

function entity(kind,options){
  const member=object({name:line,type:line,...options})
  return object({kind:z.literal(kind),id,action:z.discriminatedUnion('op',[
    action('create',{label:line.optional(),members:z.array(member).min(1).max(500)}),
    action('label',{label:line}),action('add',{member}),
    action('edit',{original:line,member:member.partial()}),action('remove',{original:line})
  ]).describe('original is the exact current column name or member signature without its visibility prefix. edit preserves omitted fields.')})
}
const view={name:line.max(64),preset:z.enum(presets),include:ids,exclude:ids.optional(),collapsed:ids.optional()}
const board={type:z.enum(['scenarios','steps','layers']),name:line.max(64)}
const change={label:line.max(120),service:line.optional().describe('Catalog ID for a board-local icon.'),
  from:id.optional(),target:id.optional(),caption:line.max(120).optional()}
const hex=z.string().regex(/^#[0-9a-fA-F]{6}$/)
export const visualEdit=z.discriminatedUnion('kind',[
  object({kind:z.literal('content'),action:z.discriminatedUnion('op',[
    action('create',{id,format:z.enum(['text','markdown','code','note']),content:z.string().min(1).max(32768),
      language:z.enum(languages).optional(),width:index.min(40).max(4000).optional(),
      position:z.tuple([z.number().int().min(-999999).max(999999),z.number().int().min(-999999).max(999999)]).optional()}),
    action('remove',{id}),action('resize',{id,width:index.min(40).max(4000)})
  ])}),
  object({kind:z.literal('component'),action:action('remove',{ids:ids.min(1).max(500)
    .refine(v=>new Set(v).size===v.length,'List each component once.')})
    .describe('Remove components by exact shape ID together with their connections. Groups, locked components and components that questions, decisions, journeys, scenarios or steps depend on are refused.')}),
  object({kind:z.literal('size'),id,action:z.discriminatedUnion('op',[
    action('set',{width:index.min(1).max(10000).optional(),height:index.min(1).max(10000).optional(),
      position:z.tuple([z.number().min(-999999).max(999999),z.number().min(-999999).max(999999)]).optional()
        .describe('New top-left corner [x,y] of a component. Omit to keep its place.')}),
    action('reset',{})
  ]).describe('Resize one component or group by exact shape ID, in diagram units. reset returns to automatic sizing. Pins every position so nothing else moves. Refuses locked components and sizes too small for the label, icon or members.')}),
  object({kind:z.literal('connection'),action:action('remove',{ids:ids.min(1).max(500)
    .refine(v=>new Set(v).size===v.length,'List each connection once.')})
    .describe('Remove connections by exact edge ID, including the index. Both components stay. Later parallel connections move up one index, so read edgeIds in the result. Connections that questions, decisions, journeys, scenarios or steps depend on are refused.')}),
  object({kind:z.literal('connectionLabel'),id,label:z.string().max(32768).describe('Display text for one exact edge ID. An empty string clears it. Protocol and operation stay unchanged.')}),
  object({kind:z.literal('explanation'),action:object({op:z.enum(['add','remove']),from:id,to:id})}),
  entity('table',{constraint:z.enum(constraints).optional()}),
  entity('class',{visibility:z.enum(['','+','-','#']).optional()}),
  object({kind:z.literal('relationship'),action:z.discriminatedUnion('op',[
    action('add',{src:id,dst:id,relation:z.enum(Object.keys(relations)),label:line.optional()}),
    action('remove',{index,src:id,dst:id})
  ]).describe('References connects table.column endpoints. UML links use class IDs. Removal requires the relationship index and endpoints from inspect_visual.')}),
  object({kind:z.literal('sequence'),action:sequence}),
  object({kind:z.literal('style'),name:line,properties:object({fill:hex.optional(),stroke:hex.optional(),'font-color':hex.optional()}),
    targets:z.union([ids.min(1),z.enum(['nodes','connectors'])]).describe('Exact shape or edge IDs, or a bulk selector. Updating a class affects all its existing users.')}),
  object({kind:z.literal('grid'),group:id,action:z.discriminatedUnion('op',[
    action('set',{axis:z.enum(['grid-columns','grid-rows']),count:index.min(1),gap:index.max(500),order:ids.optional()}),
    action('remove',{})
  ])}),
  object({kind:z.literal('view'),action:z.discriminatedUnion('op',[
    action('create',view),action('edit',{id,...object(view).partial().shape}),action('remove',{id})
  ])}),
  object({kind:z.literal('board'),action:z.discriminatedUnion('op',[
    action('create',{...board,...change}),action('edit',{...board,...change}),
    action('remove',{...board,detach:z.boolean().optional().describe('Explicitly switch linked scenes to the full diagram.')})
  ]).describe('Top-level boards. Add a component or set target to an existing board component. from adds an incoming link.')})
])
