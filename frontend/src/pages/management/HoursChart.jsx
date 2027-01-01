import {BarChart,Bar,XAxis,YAxis,CartesianGrid,Tooltip,ResponsiveContainer} from 'recharts';
export default function HoursChart({chart}){return <div style={{width:'100%',minWidth:Math.max(320,chart.length*36),height:270}}>
        <ResponsiveContainer width="100%" height="100%"><BarChart data={chart} margin={{top:8,right:12,bottom:18,left:0}} accessibilityLayer>
          <CartesianGrid stroke="currentColor" strokeOpacity={.12} vertical={false}/><XAxis dataKey="date" tick={{fontSize:11}} stroke="currentColor" tickFormatter={v=>v.slice(5)}/><YAxis tick={{fontSize:11}} stroke="currentColor" unit=" h" width={56}/>
          <Tooltip formatter={(value,name)=>[Number(value).toFixed(1)+' h',name]} labelFormatter={v=>'Period starting '+v} contentStyle={{background:'#eff8ff',color:'#142a3b',borderRadius:12}}/>
          <Bar dataKey="productive" name="Productive time" fill="#0c9299" radius={[4,4,0,0]} isAnimationActive={false}/><Bar dataKey="target" name="Target" fill="#818bd5" radius={[4,4,0,0]} isAnimationActive={false}/>
        </BarChart></ResponsiveContainer>
      </div>;}
