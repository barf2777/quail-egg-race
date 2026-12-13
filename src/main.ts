import { playPeep } from "./audio"
import { Game } from "./game"
import "./style.css"
import { mount } from "./ui"

const game = new Game()

mount(game, (dt) => {
  game.tick(dt)
  for (const peep of game.pullPeeps()) playPeep(peep)
})
