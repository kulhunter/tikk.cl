const q=new URLSearchParams(location.search),game=q.get('game')
if(game==='caribe')import('./main.js')
else if(['carrera','orbita','penales'].includes(game))import('./studio.js')
else import('./home.js')
