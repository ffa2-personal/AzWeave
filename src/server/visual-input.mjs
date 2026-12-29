// The input of the two visual edit tools. Their full schema was a third of the
// whole tool list, so clients get a short summary generated from it, and the
// server applies the schema itself, with the same messages.
import {z} from 'zod'
import {visualEdit} from '../core/visual-schema.mjs'
import {strictArguments} from './tool-arguments.mjs'

const strict=z.object({edit:strictArguments(visualEdit)})
function form(schema){
  const choices=schema.anyOf??schema.oneOf
  if(choices)return choices.map(form).join(' | ')
  if('const' in schema)return JSON.stringify(schema.const)
  if(schema.enum)return schema.enum.map(value=>JSON.stringify(value)).join('|')
  if(schema.prefixItems)return `[${schema.prefixItems.map(form).join(', ')}]`
  if(schema.type==='array')return `[${form(schema.items)}]`
  if(schema.type!=='object')return schema.type==='integer'?'int':schema.type
  const required=new Set(schema.required)
  return `{${Object.entries(schema.properties).map(([key,value])=>`${key}${required.has(key)?'':'?'}: ${form(value)}`).join(', ')}}`
}
const notes=schema=>[schema.description,...Object.values(schema.properties??{}).map(value=>value.description)].filter(Boolean)
const kinds=z.toJSONSchema(visualEdit,{io:'input',unrepresentable:'any'})
const options=kinds.oneOf??kinds.anyOf

export const visualForms='One of these forms. A question mark means optional. The server checks every field.\n'+
  options.map(option=>[form(option),...notes(option)].join(' ')).join('\n')
export const visualInput=z.looseObject({kind:z.enum(options.map(option=>option.properties.kind.const))})
export function readVisualEdit(edit,tool){
  const {data,error}=strict.safeParse({edit})
  if(error)throw Error(`MCP error -32602: Input validation error: Invalid arguments for tool ${tool}: `+error.issues.map(({message,path})=>`${message} at ${path.join('.')}`).join('\n'))
  return data.edit
}
