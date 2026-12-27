// O player da Twitch toca escondido e mudo só pelos pontos: em 160p ele gasta bem menos do decodificador de
// vídeo da GPU que em 1080p60. O player lê a qualidade desta chave ao abrir; canal sem 160p fica na que tiver.
// Com a janela na tela, a engrenagem do player ainda troca a qualidade, até a página recarregar.
(() => {
  if (location.hostname !== 'player.twitch.tv') return;
  try {
    localStorage.setItem('video-quality', JSON.stringify({ default: '160p30' }));
  } catch { }
})();
