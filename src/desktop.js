import {mount} from './app.js'
const unmount=mount(window.luxHost)
window.addEventListener('unload',unmount,{once:true})
