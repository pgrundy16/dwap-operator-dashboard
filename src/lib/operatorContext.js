import { createContext, useContext } from "react";

// Role of the signed-in person, for showing or hiding controls only. The server and the Script enforce every permission themselves.
// Demo mode has no account and exposes the full workspace over synthetic data.
export const OperatorContext = createContext({ role: "admin", name: "" });
export const useOperator = () => useContext(OperatorContext);
