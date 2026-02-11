from functools import wraps


def login_required(view_func):
    @wraps(view_func)
    def wrapped(*args, **kwargs):
        # Placeholder: add session validation when auth is implemented.
        return view_func(*args, **kwargs)

    return wrapped
