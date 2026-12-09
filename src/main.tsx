import React from "react";
import { createRoot } from "react-dom/client";
import { ZEROBall } from "./ZEROBall";
import "./index.css";
import "./tailwind.css";

createRoot(document.getElementById("root")!).render(
  <React.StrictMode><ZEROBall /></React.StrictMode>
);
