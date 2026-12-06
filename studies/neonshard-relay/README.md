# NEONSHARD — After the Blackout

[Play the three-clash encounter](https://tianz88-bit.github.io/game-prototypes/studies/neonshard-relay/).

Gemma releases a prism. Tag to G.P. Tee and intercept it before the ring empties to redirect it into Myuse's field. A/D or arrows move, X tags, and Z or Space performs the current character's action. Touch controls appear below the arena. A missed clash can be retried.

Manual timing is an experiment. Watch Auto uses the same simulation to illustrate the GDD's automatic same-target follow-up. Each clash spends one AP and one PP. This slice models contact, direction and timing. Campaign progression and the full damage formula are outside its scope.

Gemma uses fourteen throw cels sampled from the existing SpriteSheep sequence. Tee has six independently illustrated cels per facing. Myuse floats within a procedural shield whose impact point depends on launch distance. The finish screen uses the ensemble poster.

Open `game/project.godot` in Godot 4.7.2. Run `godot --headless --path game --script res://test.gd` for model checks. After installing matching Godot web export templates, rebuild with `godot --headless --path game --editor --import` then `godot --headless --path game --export-release Web ../../../public/studies/neonshard-relay/index.html`. GitHub Pages serves the single-threaded export under this study's URL.
