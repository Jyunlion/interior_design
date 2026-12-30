import { lazyExtra } from '../../lib/lazyExtra.ts'
import SignatureImage from '../SignatureImage.tsx'
import PlainQuoteItems from './PlainQuoteItems.tsx'

export const SignedQuoteItems = lazyExtra(() => import('./SignedQuoteItems.tsx'), PlainQuoteItems)
export const SignatureThumb = lazyExtra(() => import('./SignatureThumb.tsx'), SignatureImage)
