using System;
using System.Linq;
using System.Text;
using System.Web.Script.Serialization;
using Windows.UI.Input.Inking;
using Windows.Foundation;
class Ink {
    [MTAThread]
    static void Main(){
        Console.OutputEncoding = new UTF8Encoding(false);
        var lines = new JavaScriptSerializer().Deserialize<double[][][]>(Console.In.ReadToEnd());
        var strokes = new InkStrokeContainer();
        var builder = new InkStrokeBuilder();
        foreach(var line in lines){
            strokes.AddStroke(builder.CreateStroke(line.Select(p=>new Point(p[0],p[1])).ToList()));
        }
        var recognizer=new InkRecognizerContainer();
        var results=recognizer.RecognizeAsync(strokes,InkRecognitionTarget.All).AsTask().GetAwaiter().GetResult();
        Console.WriteLine(string.Join(" ",results.Select(r=>r.GetTextCandidates().FirstOrDefault())));
    }
}
