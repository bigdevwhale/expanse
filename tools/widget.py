"""Build the Android quick capture debug widget from the installed SDK."""
import os
from pathlib import Path
import subprocess
from zipfile import ZipFile

root = Path(__file__).resolve().parents[1]
src = root / 'widget'
out = root / 'build' / 'widget'
classes = out / 'classes'
classes.mkdir(exist_ok=True,parents=True)
jdk = Path(os.getenv('JAVA_HOME', r'C:\Program Files\Android\Android Studio\jbr'))
sdk = Path(os.getenv('ANDROID_HOME',Path(os.environ['LOCALAPPDATA'])/'Android/Sdk'))
tools = sdk / 'build-tools/35.0.0'
jar = sdk / 'platforms/android-35/android.jar'
key = Path.home()/'.android/debug.keystore'
apk = root / 'build/Prostor-Widget.apk'

def run(*args):
    subprocess.run([str(x) for x in args],cwd=out,check=True)

run(tools/'aapt2.exe','compile','--dir',src/'res','-o','res.zip')
run(tools/'aapt2.exe','link','-o','widget.apk','--manifest',src/'AndroidManifest.xml','-I',jar,'--java',out,'res.zip')
run(jdk/'bin/javac.exe','-encoding','UTF-8','--release','8','-classpath',jar,'-d',classes,*list((src/'src').glob('*.java')),out/'ru/prostor/quick/R.java')
run(jdk/'bin/java.exe','-cp',tools/'lib/d8.jar','com.android.tools.r8.D8','--lib',jar,'--min-api','26','--output',out,*list(classes.rglob('*.class')))
with ZipFile(out/'widget.apk','a') as z:
    z.write(out/'classes.dex','classes.dex')
run(tools/'zipalign.exe','-f','4','widget.apk','aligned.apk')
signer=[jdk/'bin/java.exe','-jar',tools/'lib/apksigner.jar']
run(*signer,'sign','--ks',key,'--ks-pass','pass:android','--out',apk,'aligned.apk')
run(*signer,'verify','--verbose',apk)
print(apk)
