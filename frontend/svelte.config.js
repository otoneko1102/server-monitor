// 'adapter-auto' の代わりに 'adapter-static' をインポートします
import adapter from "@sveltejs/adapter-static";

/** @type {import('@sveltejs/kit').Config} */
const config = {
  kit: {
    // adapterをadapter-staticに変更します
    adapter: adapter({
      // SPA(Single Page Application)モードで動作させるための必須設定です。
      // これにより、どのURLにアクセスしてもindex.htmlが返され、
      // Svelteアプリがブラウザ側でルーティングを行えるようになります。
      fallback: "index.html",
    }),
  },
};

export default config;
