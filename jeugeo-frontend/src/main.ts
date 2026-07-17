// Frontend entry point. Pulls in the shared design-system stylesheet (tokens +
// reset + base), the game's own styles, then boots the GéoQuizz game (its logic
// lives in the ./game modules).
import "./design-system/index.css";
import "./game/styles/index.css";
import "./game/app.ts";
