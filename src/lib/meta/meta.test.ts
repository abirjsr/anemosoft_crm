import {expect,it,vi,afterEach} from 'vitest'
import {encrypt,decrypt} from '@/lib/whatsapp/encryption'
import {graph,id,uuid} from './core'
afterEach(()=>{vi.unstubAllGlobals();vi.unstubAllEnvs()})
it('guards identifiers and authenticates encrypted tokens',()=>{
 expect(()=>id('../me')).toThrow();expect(()=>uuid('other')).toThrow()
 const c=encrypt('sample');expect(c).not.toContain('sample');expect(decrypt(c)).toBe('sample')
})
it('never replays ambiguous mutations',async()=>{
 vi.stubEnv('META_SOCIAL_VERSION','v25.0')
 const f=vi.fn(async()=>Response.json({error:{code:4}},{status:429}));vi.stubGlobal('fetch',f)
 await expect(graph('123/feed','dummy',{},true)).rejects.toMatchObject({retry:true})
 expect(f).toHaveBeenCalledTimes(1)
})

