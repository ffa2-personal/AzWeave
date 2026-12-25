import {api} from './store.mjs'
import {createVerifyMoves} from '../core/documentation-moves.mjs'

export const verifyMoves=createVerifyMoves({api})
