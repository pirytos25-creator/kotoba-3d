import { z } from 'zod';

/** Rejestr zasobów. Wpis bez jasnej licencji nie przejdzie walidacji. */
export const assetSchema = z
  .strictObject({
    id: z.string().regex(/^[a-z0-9_]+$/),
    name: z.string().min(1),
    origin: z.enum(['own', 'ambientCG', 'Poly Haven', 'Kenney', 'Quaternius', 'Poly Pizza']),
    url: z.url().nullable(),
    license: z.enum(['własny', 'CC0-1.0', 'CC-BY-3.0']),
    attribution: z.string().nullable(),
    kind: z.enum(['model', 'model-pack', 'animation-pack', 'texture', 'hdri', 'sound-pack']),
    formats: z.array(z.string()).min(1),
    bytes: z.int().positive().nullable(),
    purpose: z.string().min(1),
    vocabulary: z.array(z.string().regex(/^t[12]-w\d{4}$/)),
    /** candidate: sprawdzony, niepobrany · raw: w projekcie · optimized: gotowy do aplikacji */
    status: z.enum(['candidate', 'raw', 'optimized']),
    file: z.string().nullable(),
  })
  .refine((a) => a.license !== 'CC-BY-3.0' || a.attribution, { error: 'CC-BY wymaga podpisu autora' })
  .refine((a) => a.status === 'candidate' || a.file, { error: 'Zasób w projekcie wymaga ścieżki' });

export const registrySchema = z.strictObject({
  checkedOn: z.iso.date(),
  assets: z.array(assetSchema),
});
export type Asset = z.infer<typeof assetSchema>;
