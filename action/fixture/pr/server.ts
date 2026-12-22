import { serve } from '../app.ts';

await serve(true, Number(process.env['PORT']));
