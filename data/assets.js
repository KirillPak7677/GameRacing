// =====================================================================
//  ПРОЧИЕ ФАЙЛЫ: логотип, иконки, музыка.
//  Пусто ("") — игра показывает простую заглушку (текст или значок).
//  Когда команда пришлёт файлы, положите их в папку assets и впишите путь.
// =====================================================================
window.GAME_DATA = window.GAME_DATA || {};
window.GAME_DATA.assets = {
  logo: "",                 // например "assets/ui/logo.png" (1024×512)
  icons: {                  // PNG/SVG 128×128
    money: "", nitro: "", lock: "",
    topSpeed: "", accel: "", handling: "", braking: "", nitro_up: "", mass: "",
  },
  music: "",                // например "assets/audio/music.mp3" — играет в меню и в гонке
  trackPreviews: {},        // { city_ring: "assets/previews/city_ring.jpg", ... } (1280×720)
};
