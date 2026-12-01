import subprocess, zipfile, json
from pathlib import Path
out=Path("release-artifacts"); out.mkdir(exist_ok=True)
version=json.loads(Path("package.json").read_text())["version"].replace(".","_").replace("-","_")
base="14721d5cd284e8f72565a4765b7294b9ab0cbdd0"
(out/f"NBDT_Full_Project_v{version}.zip").write_bytes(subprocess.check_output(["git","archive","--format=zip","HEAD"]))
paths=subprocess.check_output(["git","diff","--name-only","--diff-filter=ACM","-z",base,"HEAD"]).decode().split("\0")
with zipfile.ZipFile(out/f"NBDT_GitHub_Changed_Files_v{version}.zip","w",zipfile.ZIP_DEFLATED) as z:
 for path in filter(None,paths): z.writestr(path,subprocess.check_output(["git","show","HEAD:"+path]))
