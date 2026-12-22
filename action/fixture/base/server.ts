import { serve } from '../app.ts';

await serve(false, Number(process.env['PORT']));
