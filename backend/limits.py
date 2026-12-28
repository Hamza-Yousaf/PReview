import signal
from contextlib import contextmanager, suppress

import psutil


# Not a TimeoutError, because Lizard ignores those while it reads a file
class AnalyzerTimeout(Exception):
    pass


@contextmanager
def time_limit(seconds: int):
    """Stop the code inside, and any programs it started, after some time."""

    def stop(signal_number, frame):
        # Semgrep starts more programs, which would keep running without it
        for program in psutil.Process().children(recursive=True):
            # It may have just ended by itself
            with suppress(psutil.NoSuchProcess):
                program.kill()
        raise AnalyzerTimeout(f"Stopped after {seconds} seconds")

    # The system sends this signal when the time is up, which calls stop
    signal.signal(signal.SIGALRM, stop)
    signal.alarm(seconds)
    try:
        yield
    finally:
        # Turns the alarm off
        signal.alarm(0)
