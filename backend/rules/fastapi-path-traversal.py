import os

from fastapi import FastAPI
from fastapi.responses import FileResponse

app = FastAPI()


@app.get("/reports")
def read_report(name: str):
    # ruleid: fastapi-path-traversal
    with open(f"reports/{name}") as report:
        return report.read()


@app.get("/download")
async def download(folder: int, name: str):
    path = "files/" + name
    # ruleid: fastapi-path-traversal
    return FileResponse(path)


@app.get("/safe")
def read_safely(name: str):
    # ok: fastapi-path-traversal
    with open("reports/" + os.path.basename(name)) as report:
        return report.read()


@app.get("/numbered")
def read_numbered(number: int):
    # ok: fastapi-path-traversal
    with open(f"reports/{number}.txt") as report:
        return report.read()


def read_config(name: str):
    # ok: fastapi-path-traversal
    with open(name) as config:
        return config.read()
