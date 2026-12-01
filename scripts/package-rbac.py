import subprocess, zipfile
from pathlib import Path
base = "784550574cfd8e91995d579edf3618101a96553b"
out = Path("release-artifacts")
out.mkdir(exist_ok=True)
(out/"NBDT_Full_Project_v0_6_129.zip").write_bytes(subprocess.check_output(["git","archive","--format=zip","HEAD"]))
names = subprocess.check_output(["git","diff","--name-only","--diff-filter=ACM","-z",base,"HEAD"]).decode().split("\0")
with zipfile.ZipFile(out/"NBDT_GitHub_Changed_Files_v0_6_129.zip","w",zipfile.ZIP_DEFLATED) as z:
    for name in filter(None,names):
        z.writestr(name,subprocess.check_output(["git","show","HEAD:"+name]))
