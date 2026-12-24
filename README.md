# Shadow Play

A candlelit puppet theatre puzzle, made for [Tinkerbin](https://tinkerbin.co.uk).

A wooden puppet made of blocks stands in front of a candle. Drag to spin it, and watch its shadow move on the curtain. When the shadow fills the gold outline, the puppet's shadow comes to life and you find out what it was: a duck, a chair, a dragon...

- 16 acts. From act 10 there are two candles and two screens, and both shadows have to match at once.
- Drag to spin, or use the turn buttons. **Snap** tidies the angle to the nearest 15°. The outline glows brighter as you get close, and a match meter fills up.
- Three stars for under 40 seconds.
- True 3D with a tiny hand-written renderer, no 3D library.

Play it at **https://plan2pixel.github.io/shadow-play/**

Works in a sandboxed iframe, on phones and in the 16:9 Tinkerbin player. Progress in `localStorage`, sound after the first tap with a mute button, and pause with ❚❚, P or Esc. Arrow keys turn and Space snaps.

```bash
npm install
npm run dev
npm run build
```

Vite and TypeScript with no runtime libraries. MIT licence.
