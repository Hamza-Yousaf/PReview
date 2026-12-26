from cryptography.fernet import Fernet

from settings import ENCRYPTION_KEY

fernet = Fernet(ENCRYPTION_KEY)


def encrypt(text: str) -> str:
    return fernet.encrypt(text.encode()).decode()


def decrypt(text: str) -> str:
    return fernet.decrypt(text.encode()).decode()
