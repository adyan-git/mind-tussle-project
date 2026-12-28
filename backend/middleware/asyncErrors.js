import Layer from "express/lib/router/layer.js";

// Express 4 ignores rejected promises, which leaves the request without a reply.
Layer.prototype.handle_request = function (req, res, next) {
    if (this.handle.length > 3) return next();

    try {
        const result = this.handle(req, res, next);
        if (typeof result?.catch === "function") {
            result.catch((error) => next(error || new Error("Request failed")));
        }
    } catch (error) {
        next(error);
    }
};
