import React from "react";
import { createRoot } from "react-dom/client";
import Twixt from "../app/twixt";
import DotsAndBoxes from "../app/dots-and-boxes/game";
import "../app/globals.css";
createRoot(document.getElementById("root")!).render(<React.StrictMode>{location.pathname === "/dots-and-boxes" ? <DotsAndBoxes/> : <Twixt/>}</React.StrictMode>);
