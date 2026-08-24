from flask import Flask, jsonify
from flask_cors import CORS

from config import ALLOWED_ORIGINS, local_auth_enabled, PORT
from routes.users import users_bp
from routes.items import items_bp
from routes.social import social_bp
from routes.public import public_bp
from routes.external import external_bp


def create_app():
    app = Flask(__name__)
    origins = "*" if ALLOWED_ORIGINS == "*" else [o.strip() for o in ALLOWED_ORIGINS.split(",")]
    CORS(app, resources={r"/api/*": {"origins": origins}}, supports_credentials=False)

    @app.get("/api/health")
    def health():
        return jsonify(
            status="ok",
            app="recomiendo",
            auth="local" if local_auth_enabled() else "firebase",
        )

    app.register_blueprint(users_bp, url_prefix="/api/users")
    app.register_blueprint(items_bp, url_prefix="/api/items")
    app.register_blueprint(social_bp, url_prefix="/api")
    app.register_blueprint(public_bp, url_prefix="/api")
    app.register_blueprint(external_bp, url_prefix="/api/external")
    if local_auth_enabled():
        from routes.auth_local import auth_local_bp

        app.register_blueprint(auth_local_bp, url_prefix="/api")

    @app.errorhandler(404)
    def not_found(_):
        return jsonify(error="Ruta no encontrada"), 404

    @app.errorhandler(500)
    def server_error(e):
        return jsonify(error=str(e)), 500

    return app


if __name__ == "__main__":
    create_app().run(host="127.0.0.1", port=PORT, debug=True)
