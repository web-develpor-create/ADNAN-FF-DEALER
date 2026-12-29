// One-off asset generator for the reference-match redesign.
import fs from 'fs';

// z-ai-web-dev-sdk is installed globally, not in the project's node_modules.
const { default: ZAI } = await import('/home/z/.bun/install/global/node_modules/z-ai-web-dev-sdk/dist/index.js');

const jobs = [
  {
    out: 'public/hero-art.png',
    size: '1440x736',
    prompt:
      'Cinematic esports key art: anime style young male gamer hero with spiky white hair, black face mask, black tactical jacket, one hand reaching forward glowing with electric purple energy, huge glowing purple dragon coiling behind him with violet neon lightning, dark navy blue night battlefield background with cargo plane dropping parachutes in the sky, purple neon rim lighting, deep dark blue-black gradient on the left side fading to black, professional game promotional banner art, ultra detailed, vibrant purple and violet palette, no text, no words, no letters'
  },
  {
    out: 'public/card-backdrop.png',
    size: '1152x864',
    prompt:
      'Dark abstract gaming background texture: deep navy black gradient with glowing electric purple and violet neon light streaks, subtle hexagonal tech pattern, soft glowing particles, esports UI backdrop, moody atmospheric, no characters, no text, no words, no letters, no logos'
  }
];

for (const job of jobs) {
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const zai = await ZAI.create();
      const res = await zai.images.generations.create({
        prompt: job.prompt,
        size: job.size
      });
      const b64 = res?.data?.[0]?.base64;
      if (!b64) throw new Error('no base64 in response');
      fs.writeFileSync(job.out, Buffer.from(b64, 'base64'));
      console.log('OK ' + job.out + ' (' + job.size + ')');
      break;
    } catch (e) {
      console.error('attempt ' + attempt + ' failed for ' + job.out + ': ' + (e && e.message));
      if (attempt === 3) process.exitCode = 1;
      else await new Promise((r) => setTimeout(r, 2000));
    }
  }
}
