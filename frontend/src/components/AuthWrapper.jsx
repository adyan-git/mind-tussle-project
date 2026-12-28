import React from "react";
import { Navigate, useLocation } from "react-router-dom";
import { getUserFromStorage } from "../utils/localStorage";

const AuthWrapper = ({ children }) => {
    const user = getUserFromStorage();
    const { pathname } = useLocation();

    if (!user) return <Navigate to="/login" />;
    if (user.role === "user" && pathname.startsWith("/admin")) return <Navigate to="/" replace />;
    return children;
};

export default AuthWrapper;
