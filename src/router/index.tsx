import { createBrowserRouter } from "react-router-dom";
import Layouts from "../components/Layouts";
import Audioworklet from "../pages/Audioworklet";
import Normal from "../pages/Normal";
import ScriptProcess from "../pages/Scriptprocess";

const router = createBrowserRouter([
  {
    path: "/",
    element: <Layouts />,
    children: [
      { index: true, element: <Normal /> }, //基于浏览器提供的api实现的asr和tts
      { path: "scriptprocess", element: <ScriptProcess /> }, //基于scriptprocess的asr和tts
      { path: "audioworklet", element: <Audioworklet /> }, //基于audioworklet的asr和tts
    ],
  },
]);

export default router;
